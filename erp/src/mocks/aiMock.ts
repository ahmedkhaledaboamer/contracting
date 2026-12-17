import type { MockImplementation } from '../lib/api';
import { roles, roleOfUser } from '../lib/permissions';
import type { aiContract } from '../features/ai/repository';
import { answerQuestion, type AssistantData } from '../features/ai/engine';
import { predict, type PredictionData } from '../features/ai/predictions';
import { feedbackFor, monthlyAccuracy, withFeedback } from '../features/ai/feedback';
import {
  DEFAULT_THRESHOLDS,
  feedbackByKind,
  sameThresholds,
  thresholdsError,
  type AiThresholds,
  type ThresholdChange
} from '../features/ai/thresholds';
import { auditSensitive } from '../features/security/audit';
import type { PredictionFeedback } from '../features/ai/types';
import { predictionKindsFor } from '../features/ai/permissions';
import { cashAccountIds, ledger, syncLedger } from '../features/accounting/engine';
import { payrollLines } from '../features/hr/payLines';
import { clients } from '../data/clients';
import { deals } from '../data/deals';
import { employees } from '../data/employees';
import { bills, invoices, payments, payrollRuns, tickets } from '../data/finance';
import { inventory } from '../data/inventory';
import { costPostings, goodsReceipts, materialRequests, purchaseOrders } from '../data/procurement';
import { projects, techTasks } from '../data/projects';
import { suppliers } from '../data/suppliers';
import { MockHttpError } from './createHandlers';
import { stageProbability } from '../features/settings/engine';

/** AI-03 / AI-06: feedback on the alerts, newest last. It measures the alerts and changes no business record. */
export const predictionFeedback: PredictionFeedback[] = [];
/** AI-06: proposed, approved and rejected threshold changes, oldest first. */
export const thresholdChanges: ThresholdChange[] = [];

/** The thresholds in effect: the latest approved change, else the defaults. */
export function currentThresholds(): AiThresholds {
  return [...thresholdChanges].reverse().find((c) => c.status === 'approved')?.thresholds ?? DEFAULT_THRESHOLDS;
}

/** The live in-memory records the mock API serves to the screens; the assistant only reads them. */
export function liveAssistantData(now = new Date()): AssistantData {
  return {
    now,
    projects,
    tasks: techTasks,
    materialRequests,
    purchaseOrders,
    suppliers,
    invoices,
    tickets,
    deals,
    clients,
    employees,
    costPostings,
    technicalManagerId: roles.find((r) => r.id === 'technicalManager')?.userId,
    stageProbability
  };
}

/**
 * The records the predictions read. The cash and bank balance comes from the books: the ledger is brought up to date
 * with the source documents first (the same automatic posting every read of the books runs); the predictions
 * themselves never create, change or post a journal entry.
 */
export function livePredictionData(now = new Date()): PredictionData {
  let cashBalance: number | undefined;
  try {
    syncLedger();
    cashBalance = [...cashAccountIds()].reduce((sum, id) => sum + ledger(id).closing, 0);
  } catch {
    cashBalance = undefined;
  }
  const month = now.toISOString().slice(0, 7);
  return {
    now,
    projects,
    tasks: techTasks,
    materialRequests,
    purchaseOrders,
    goodsReceipts,
    suppliers,
    inventory,
    costPostings,
    invoices,
    payments,
    bills,
    cashBalance,
    monthlyPayroll: payrollLines(month).reduce((sum, line) => sum + line.net, 0),
    unpaidPayrollRuns: payrollRuns.filter((r) => r.status === 'approved' && r.month < month).length,
    thresholds: currentThresholds()
  };
}

/**
 * Read-only: answers from the records and changes nothing. The caller's role comes from the session (the access
 * policy already limits the endpoint to the CEO and GM); the engine also filters financial facts by role.
 */
export const aiMock: MockImplementation<typeof aiContract> = {
  askAssistant: ({ question, locale, projectId }, { actorId }) => {
    const role = roleOfUser(actorId);
    if (!role) throw new MockHttpError(403, 'common.forbiddenAction');
    if (typeof question !== 'string' || !question.trim()) throw new MockHttpError(400, 'ai.assistant.emptyQuestion');
    return answerQuestion(
      question.slice(0, 500),
      { role, locale: locale === 'ar' ? 'ar' : 'en', projectId },
      liveAssistantData()
    );
  },
  /** Only the kinds the caller's role may see are computed (CEO/GM all, PM projects, Procurement stock, Accounts cash). */
  predictions: (_input, { actorId }) => {
    const role = roleOfUser(actorId);
    if (!role) throw new MockHttpError(403, 'common.forbiddenAction');
    const kinds = predictionKindsFor(role);
    if (kinds.length === 0) throw new MockHttpError(403, 'common.forbiddenAction');
    const result = predict(livePredictionData(), kinds);
    return { ...result, signals: withFeedback(result.signals, predictionFeedback) };
  },
  /** Feedback on the kinds the caller may see, and the accuracy per month over that feedback. */
  predictionFeedback: (_input, { actorId }) => {
    const kinds = kindsOf(actorId);
    const own = predictionFeedback.filter((f) => kinds.includes(f.kind));
    return { feedback: [...own].reverse(), accuracy: monthlyAccuracy(own) };
  },
  /** On a live alert the caller can see; a dismissal needs a reason. */
  recordPredictionFeedback: (input, { actorId }) => {
    const kinds = kindsOf(actorId);
    const signal = predict(livePredictionData(), kinds).signals.find((s) => s.id === input.signalId);
    try {
      const row = feedbackFor(signal, input, actorId, new Date().toISOString(), `pfb-${predictionFeedback.length + 1}`);
      predictionFeedback.push(row);
      return row;
    } catch (e) {
      const key = (e as Error).message;
      if (key === 'ai.feedback.unknownSignal') throw new MockHttpError(404, key);
      if (key === 'ai.feedback.reasonRequired') throw new MockHttpError(422, 'validation.invalid', { reason: key });
      throw new MockHttpError(422, key);
    }
  },
  thresholds: () => ({
    current: currentThresholds(),
    pending: thresholdChanges.find((c) => c.status === 'pending'),
    history: thresholdChanges.filter((c) => c.status !== 'pending').reverse(),
    feedback: feedbackByKind(predictionFeedback)
  }),
  proposeThresholds: ({ thresholds, reason }, { actorId }) => {
    const error = thresholds ? thresholdsError(thresholds) : 'ai.thresholds.err.range';
    if (error) throw new MockHttpError(422, 'validation.invalid', { thresholds: error });
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'ai.thresholds.err.reason' });
    if (thresholdChanges.some((c) => c.status === 'pending'))
      throw new MockHttpError(409, 'ai.thresholds.pendingExists');
    const previous = currentThresholds();
    if (sameThresholds(previous, thresholds)) throw new MockHttpError(409, 'ai.thresholds.unchanged');
    const change: ThresholdChange = {
      id: `ait-${thresholdChanges.length + 1}`,
      thresholds,
      previous,
      reason: reason.trim().slice(0, 500),
      status: 'pending',
      proposedBy: actorId,
      proposedAt: new Date().toISOString()
    };
    thresholdChanges.push(change);
    auditSensitive(actorId, 'security', 'proposed new AI alert thresholds', change.id);
    return change;
  },
  decideThresholds: ({ id, approve, note }, { actorId }) => {
    const change = thresholdChanges.find((c) => c.id === id);
    if (!change) throw new MockHttpError(404, 'common.notFound');
    if (change.status !== 'pending') throw new MockHttpError(409, 'ai.thresholds.decided');
    // Maker-checker: whoever proposed a change never approves it.
    if (change.proposedBy === actorId) throw new MockHttpError(403, 'ai.thresholds.ownChange');
    Object.assign(change, {
      status: approve ? 'approved' : 'rejected',
      decidedBy: actorId,
      decidedAt: new Date().toISOString(),
      ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {})
    });
    auditSensitive(
      actorId,
      'security',
      `${approve ? 'approved' : 'rejected'} the AI alert thresholds change`,
      change.id
    );
    return change;
  }
};

function kindsOf(actorId: string) {
  const role = roleOfUser(actorId);
  const kinds = role ? predictionKindsFor(role) : [];
  if (kinds.length === 0) throw new MockHttpError(403, 'common.forbiddenAction');
  return kinds;
}
