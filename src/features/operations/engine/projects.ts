import type { L } from '../../../types/domain';
import type { ProjectHandoff } from '../../../types/records';
import type {
  ProjectBudget,
  Project,
  BudgetBaseline,
  LaborCostSource,
  LaborCostEntry
} from '../../../types/operations';
import { projectHandoffs, contracts } from '../../../data/chain';
import { invoices } from '../../../data/finance';
import { gateBlocker, projectGate } from '../../handoff/gate';
import { clientById } from '../../../data/clients';
import { projects, buildProject } from '../../../data/projects';
import { nextCode, projectTemplates } from '../../../data/settings';
import { workflowCases } from '../../../data/workflows';
import { buildPhases, buildMilestones, buildAreas, healthOf } from '../../../utils/projects';
import { nextSerial, must } from '../../engineUtils';
import { employees } from '../../../data/employees';
import { laborCosts } from '../../../data/costing';
import { recordChange } from '../../projects/history';
import { now, projectOf, log, notify, projectLink } from './shared';
import { assertTeamProposal, proposal } from './team';

/* ---------- registration ---------- */

export interface RegisterInput {
  handoffId: string;
  title: L;
  pmId: string;
  engineerId: string;
  supervisorId: string;
  technicianIds: string[];
  consultantId: string;
  contractorId: string;
  startDate: string;
  endDate: string;
  /** The phase template (Settings › Project templates); the first one when left out. */
  templateId?: string;
  /** Required when a proposed member is on approved leave during the project dates. */
  teamNote?: string;
  /** The cost estimate from the approved BOQ; it becomes the frozen baseline. Defaults to the standard split. */
  budget?: Pick<ProjectBudget, 'material' | 'labor' | 'subcontract' | 'other'>;
}

/* ---------- budget baseline and cost estimate ---------- */

const estimateSum = (b: Pick<ProjectBudget, 'material' | 'labor' | 'subcontract' | 'other'>) =>
  b.material + b.labor + b.subcontract + b.other;

/** Freezes the budget baseline from the current estimate. It is set once and never changed afterwards. */
export function freezeBaseline(p: Project, actorId: string, at = now(), reason?: string): BudgetBaseline {
  if (p.budgetBaseline) return p.budgetBaseline;
  const { material, labor, subcontract, other } = p.budget;
  p.budgetBaseline = { material, labor, subcontract, other, total: estimateSum(p.budget), setAt: at, setBy: actorId };
  p.budgetAdjustments = p.budgetAdjustments ?? [];
  recordChange({
    at,
    actorId,
    subject: 'budget',
    kind: 'change',
    projectId: p.id,
    recordId: p.id,
    recordCode: p.code,
    field: 'baseline',
    to: p.budgetBaseline.total,
    reason: reason ?? p.boqCode
  });
  return p.budgetBaseline;
}

export type EstimateInput = Pick<ProjectBudget, 'material' | 'labor' | 'subcontract' | 'other'> & { reason: string };

/**
 * Revises the working cost estimate (the forecast by category). The baseline and the current budget stay as they
 * are; every changed figure is kept in the version history with the reason.
 */
export function reviseEstimate(projectId: string, input: EstimateInput, actorId: string): Project {
  const p = projectOf(projectId);
  if (!input.reason?.trim()) throw new Error('projects.budget.reasonRequired');
  const fields = ['material', 'labor', 'subcontract', 'other'] as const;
  if (fields.some((f) => !Number.isFinite(input[f]) || input[f] < 0)) throw new Error('projects.budget.invalidAmount');
  freezeBaseline(p, actorId);
  const changed = fields.filter((f) => Math.round(input[f] * 100) / 100 !== p.budget[f]);
  if (changed.length === 0) throw new Error('projects.budget.noChange');
  changed.forEach((f) => {
    const from = p.budget[f];
    p.budget[f] = Math.round(input[f] * 100) / 100;
    recordChange({
      actorId,
      subject: 'estimate',
      kind: 'change',
      projectId: p.id,
      recordId: p.id,
      recordCode: p.code,
      field: f,
      from,
      to: p.budget[f],
      reason: input.reason.trim()
    });
  });
  log(p, actorId, { en: 'revised the cost estimate', ar: 'عدّل تقدير التكلفة' }, p.code, 'projects');
  return p;
}

export interface LaborCostInput {
  projectId: string;
  employeeId: string;
  date: string;
  hours: number;
  rate: number;
  source: LaborCostSource;
  sourceCode?: string;
  note?: L;
}

/** Books direct labour to a project (hours × rate). The project's labour actual follows the records. */
export function recordLaborCost(input: LaborCostInput): LaborCostEntry {
  const p = projectOf(input.projectId);
  if (!(input.hours > 0) || !(input.rate > 0)) throw new Error('projects.labor.invalid');
  const n = nextSerial();
  const entry: LaborCostEntry = {
    ...input,
    id: `lab-${n}`,
    code: nextCode('laborCost'),
    amount: Math.round(input.hours * input.rate * 100) / 100
  };
  laborCosts.unshift(entry);
  p.budget.laborActual = Math.round((p.budget.laborActual + entry.amount) * 100) / 100;
  return entry;
}

export const unregisteredHandoffs = (): ProjectHandoff[] =>
  projectHandoffs.filter((h) => !projects.some((p) => p.handoffId === h.id));

/**
 * Registers the project with the PM's proposed team, pending the Technical Manager's approval. Until it is approved
 * the project can be planned but not executed (see assertTeamApproved). With an actor (a request from the app) the
 * leave check applies: proposing someone on approved leave in the dates needs a note.
 */
export function registerProject(input: RegisterInput, actorId?: string): Project {
  if (actorId) assertTeamProposal(input, input.startDate, input.endDate, actorId, input.teamNote);
  // B13: the Project Manager is from the Projects department (as the backend).
  if (actorId && employees.find((e) => e.id === input.pmId)?.dept !== 'projects')
    throw new Error('opsForms.project.err.pm');
  const h = must(
    projectHandoffs.find((x) => x.id === input.handoffId),
    'Hand-off'
  );
  if (projects.some((p) => p.handoffId === h.id)) throw new Error('projects.blocked.registered');
  const contract = contracts.find((c) => c.code === h.contractCode);
  // No signed contract on file means no project: the gate is never skipped.
  if (!contract) throw new Error('projects.blocked.noContract');
  const blocked = gateBlocker(projectGate(contract));
  if (blocked) throw new Error(blocked);
  const wf = workflowCases.find((c) => c.dealId === h.dealId);
  const seed = nextSerial();
  const base = buildProject({
    code: h.code,
    title: input.title,
    client: clientById[h.clientId],
    ownerId: h.ownerId,
    status: 'planning',
    seed,
    caseId: wf?.id,
    handoffId: h.id,
    leadCode: h.leadCode,
    surveyCode: h.surveyCode,
    boqCode: h.boqCode,
    quotationCode: h.quotationCode,
    contractCode: h.contractCode,
    value: h.value,
    systems: h.systems,
    projectType: h.projectType,
    boqItems: h.boqItems,
    consultantId: input.consultantId,
    contractorId: input.contractorId
  });
  const template = input.templateId ? projectTemplates.find((x) => x.id === input.templateId) : projectTemplates[0];
  if (!template) throw new Error('validation.invalid');
  const phases = buildPhases(base.id, input.startDate, input.endDate, 0, template);
  const p: Project = {
    ...base,
    pmId: input.pmId,
    engineerId: input.engineerId,
    supervisorId: input.supervisorId,
    technicianIds: input.technicianIds,
    startDate: input.startDate,
    endDate: input.endDate,
    phases,
    milestones: buildMilestones(base.id, phases, template),
    areas: buildAreas(base.id, h.systems, 0),
    logs: [],
    issues: [],
    documents: [],
    paymentTerms: h.milestones,
    received: 0,
    teamAssignment: proposal(input, actorId ?? input.pmId, input.teamNote),
    delayRecords: []
  };
  // Money already collected against the contract now belongs to the project: link it and count what was verified.
  const fromContract = invoices.filter((i) => contract && i.contractId === contract.id);
  fromContract.forEach((i) => {
    i.projectId = p.id;
  });
  p.received = Math.round(fromContract.reduce((s, i) => s + i.paid * (i.net / i.total), 0) * 100) / 100;
  // An estimate from the approved BOQ replaces the standard split; nothing has been spent on a new project yet.
  if (input.budget) Object.assign(p.budget, input.budget, { laborActual: 0, subcontractActual: 0, otherActual: 0 });
  freezeBaseline(p, actorId ?? input.pmId, now(), input.budget ? h.boqCode : undefined);
  p.health = healthOf(p);
  projects.unshift(p);
  const allowed = contract.startException;
  if (allowed?.status === 'approved')
    log(
      p,
      allowed.decidedBy ?? '',
      { en: 'allowed starting before the first payment', ar: 'سمح بالبدء قبل الدفعة الأولى' },
      contract.code,
      'sales'
    );
  notify(
    'lead',
    'technical',
    { en: `Project ${p.code} registered`, ar: `تم تسجيل المشروع ${p.code}` },
    p.title,
    projectLink(p.id)
  );
  return p;
}
