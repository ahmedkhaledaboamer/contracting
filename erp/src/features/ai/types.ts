import type { Currency, L, RoleId } from '../../types/domain';

type AiSourceType =
  | 'project'
  | 'task'
  | 'materialRequest'
  | 'purchaseOrder'
  | 'inventory'
  | 'invoice'
  | 'ticket'
  | 'deal'
  | 'client'
  | 'supplier'
  | 'finance';

/** A record the answer is based on, with a link to the page that shows it. */
export interface AiSource {
  kind: AiSourceType;
  id: string;
  label: string;
  href: string;
}

export interface AssistantContext {
  role: RoleId;
  locale?: 'en' | 'ar';
  /** The project the question was asked from ("this project"). */
  projectId?: string;
}

/**
 * A value the UI formats in its own language: plain text or number, money, a bilingual name, a date, or another
 * translation key (`label`, such as a status).
 */
export type AssistantParam =
  string | number | { money: number; currency: Currency } | { text: L } | { date: string } | { label: string };

/** Answer text as a translation key, so it reads in the UI language. A backend LLM can send plain text as `ai.assistant.freeText` with `{ text }`. */
export interface AssistantMessage {
  key: string;
  params?: Record<string, AssistantParam>;
}

export type AssistantIntent =
  | 'projectDelay'
  | 'projectStatus'
  | 'overduePayments'
  | 'materialShortage'
  | 'projectProfitability'
  | 'maintenanceTickets'
  | 'salesPipeline'
  | 'unknown';

/**
 * answered: computed from records; noData: understood, but nothing to report or the subject was not found;
 * needsSubject: several records match; restricted: the role may not receive this kind of answer; unknown: not understood.
 */
type AssistantStatus = 'answered' | 'noData' | 'needsSubject' | 'restricted' | 'unknown';

export interface AssistantAnswer {
  intent: AssistantIntent;
  status: AssistantStatus;
  summary: AssistantMessage;
  facts: AssistantMessage[];
  sources: AiSource[];
  /** 0–1: how sure the rules are that they answered the question that was asked. */
  confidence: number;
  /** What the answer was computed from. */
  basedOn: AssistantMessage;
  /** Example questions (translation keys) offered when the question was not answered. */
  suggestions: string[];
  /** Financial facts were left out because of the caller's role. */
  financialHidden: boolean;
}

export interface CallSummary {
  summary: string;
  suggestedPriority: 'low' | 'medium' | 'high' | 'urgent';
  suggestedCategory: 'maintenance' | 'warranty' | 'complaint';
  linkedProjectId?: string;
}

/** What a prediction is about (proposal sections 17 and 25). */
export type PredictionKind = 'projectDelay' | 'budgetOverrun' | 'stockShortage' | 'cashFlowPressure';
export type PredictionLevel = 'low' | 'medium' | 'high';
export type PredictionConfidence = 'low' | 'medium' | 'high';
/**
 * ruleBased: too little history, so the probability is a rule-of-thumb estimate (rounded to 10%);
 * statistical: simple frequencies over the company's own completed records (no machine learning).
 */
export type PredictionMethod = 'ruleBased' | 'statistical';

/**
 * One risk signal, computed from the records. Read-only: it never changes a record and never posts a journal entry.
 * Reasons and limits are translation keys with raw values, like the assistant's answers.
 */
export interface PredictionSignal {
  id: string;
  kind: PredictionKind;
  /** The project, item or company the signal is about. */
  subject: AiSource;
  /** 0–1. Rule-based estimates are rounded to 10% so they never look more precise than they are. */
  probability: number;
  level: PredictionLevel;
  confidence: PredictionConfidence;
  method: PredictionMethod;
  /** Comparable completed records the estimate rests on, and how many the statistical method needs. */
  history: { count: number; required: number };
  /** Why the signal fired, most important first, with the numbers. */
  reasons: AssistantMessage[];
  /** What the estimate cannot see or assumes. */
  limits: AssistantMessage[];
  sources: AiSource[];
}

/** AI-03 / AI-06: what happened to an alert, as recorded by someone who could see it. */
export type PredictionOutcome = 'confirmed' | 'falseAlarm' | 'dismissed';

/** One piece of feedback, with the alert as it stood when it was given. */
export interface PredictionFeedback {
  id: string;
  /** The alert's id (kind:subject), stable while the risk lasts. */
  signalId: string;
  kind: PredictionKind;
  subjectId: string;
  outcome: PredictionOutcome;
  /** Required when dismissing. */
  reason?: string;
  probability: number;
  level: PredictionLevel;
  by: string;
  at: string;
}

/** AI-03: one month of feedback (YYYY-MM, business time). `accuracy` is null when nothing was judged. */
export interface MonthlyAccuracy {
  month: string;
  confirmed: number;
  falseAlarms: number;
  dismissed: number;
  accuracy: number | null;
}

export interface PredictionFeedbackResult {
  /** Feedback on the kinds the caller may see, newest first. */
  feedback: PredictionFeedback[];
  accuracy: MonthlyAccuracy[];
}

export interface PredictionsResult {
  generatedAt: string;
  /** The kinds the caller's role may see (and that were computed). */
  kinds: PredictionKind[];
  /** Live alerts, each with its latest feedback; dismissed ones are left out unless they became more serious. */
  signals: (PredictionSignal & { feedback?: PredictionFeedback })[];
}

export interface AiProvider {
  askAssistant(question: string, context: AssistantContext): Promise<AssistantAnswer>;
  summarizeCall(transcript: string): Promise<CallSummary>;
  predictRisks(): Promise<PredictionsResult>;
}
