import type { SystemId } from '../../../types/domain';
import { variationApprovers } from '../../../config/variationApprovers';
import type { Project, Checklist, VariationBoqLine, Variation } from '../../../types/operations';
import { materialRequests, stockReturns } from '../../../data/procurement';
import { invoices } from '../../../data/finance';
import { openInstallments, replaceSchedule } from '../../finance/installments';
import { catalog } from '../../../data/catalog';
import { checklists } from '../../../data/projects';
import { nextCode } from '../../../data/settings';
import { boqRemaining } from '../../procurement/boqCover';
import {
  projectProgress,
  withPhaseProgress,
  healthOf,
  mandatoryTestBlockers,
  qcApproved,
  budgetFigures
} from '../../../utils/projects';
import { must, nextSerial } from '../../engineUtils';
import { roleOfUser } from '../../../lib/permissions';
import { recordChange } from '../../projects/history';
import { projectOf, now, log, DAY } from './shared';
import { freezeBaseline } from './projects';
import { assertTeamApproved } from './team';

/**
 * The site team reports progress (and, optionally, BOQ quantity installed). It is only a report: the area's
 * percent, and so the project's progress, changes when the Project Manager approves it.
 */
export function setAreaProgress(
  projectId: string,
  areaId: string,
  percent: number,
  actorId: string,
  executed?: { boqItemId: string; qty: number }
): Project {
  const p = projectOf(projectId);
  assertTeamApproved(p);
  if (actorId !== p.engineerId && !p.technicianIds.includes(actorId)) throw new Error('projects.progress.siteTeamOnly');
  must(
    p.areas.find((a) => a.id === areaId),
    'Area'
  );
  if (executed) {
    const item = p.boqItems.find((b) => b.id === executed.boqItemId);
    if (!item) throw new Error('projects.progress.unknownItem');
    if (!Number.isInteger(executed.qty) || executed.qty < 1 || installedQty(p, item.id) + executed.qty > item.qty) {
      throw new Error('projects.progress.qtyOverBoq');
    }
  }
  p.progressSubmissions.unshift({
    id: `pg-${nextSerial()}`,
    projectId,
    areaId,
    boqItemId: executed?.boqItemId,
    executedQty: executed?.qty,
    reportedPercent: Math.max(0, Math.min(100, percent)),
    reportedBy: actorId,
    reportedAt: now(),
    status: 'pending'
  });
  return p;
}

/** The quantity of a BOQ item already accepted as installed. */
const installedQty = (p: Project, boqItemId: string): number =>
  p.progressSubmissions
    .filter((s) => s.status === 'approved' && s.boqItemId === boqItemId)
    .reduce((sum, s) => sum + (s.executedQty ?? 0), 0);

export function reviewProgress(
  projectId: string,
  submissionId: string,
  approve: boolean,
  actorId: string,
  comment?: string
): Project {
  const p = projectOf(projectId);
  if (actorId !== p.pmId) throw new Error('projects.progress.onlyPm');
  const report = must(
    p.progressSubmissions.find((item) => item.id === submissionId),
    'Progress submission'
  );
  if (report.status !== 'pending') throw new Error('projects.progress.alreadyReviewed');
  // Checked again: other reports of the same item may have been approved since this one was sent.
  if (approve && report.boqItemId) {
    const item = p.boqItems.find((b) => b.id === report.boqItemId);
    if (!item) throw new Error('projects.progress.unknownItem');
    if (installedQty(p, item.id) + (report.executedQty ?? 0) > item.qty)
      throw new Error('projects.progress.qtyOverBoq');
  }
  Object.assign(report, {
    status: approve ? 'approved' : 'rejected',
    reviewedBy: actorId,
    reviewedAt: now(),
    comment: comment?.trim() || undefined
  });
  if (approve)
    must(
      p.areas.find((area) => area.id === report.areaId),
      'Area'
    ).percent = report.reportedPercent;
  const overall = projectProgress(p);
  p.phases = withPhaseProgress(p.phases, overall);
  p.health = healthOf(p);
  return p;
}

/** Completion and handover need every mandatory test to have passed. */
export function assertTestsPassed(projectId: string) {
  if (mandatoryTestBlockers(checklists, projectId).length > 0) throw new Error('projects.blocked.mandatoryTests');
  if (!qcApproved(checklists, projectId)) throw new Error('projects.blocked.qcApproval');
}

export function reviewQc(projectId: string, approve: boolean, actorId: string, reason?: string): Checklist[] {
  const role = roleOfUser(actorId);
  if (role !== 'technicalManager') throw new Error('projects.qc.onlyTechnicalManager');
  if (!approve && !reason?.trim()) throw new Error('projects.qc.reasonRequired');
  const own = checklists.filter((list) => list.projectId === projectId && list.kind === 'testing');
  if (own.length === 0) throw new Error('projects.qc.noChecklist');
  if (approve && mandatoryTestBlockers(checklists, projectId).length > 0)
    throw new Error('projects.blocked.mandatoryTests');
  own.forEach((list) =>
    Object.assign(list, {
      reviewStatus: approve ? 'approved' : 'rejected',
      reviewedBy: actorId,
      reviewedAt: now(),
      rejectionReason: approve ? undefined : reason!.trim()
    })
  );
  log(
    projectOf(projectId),
    actorId,
    approve
      ? { en: 'approved QC results', ar: 'اعتمد نتائج الجودة' }
      : { en: 'rejected QC results', ar: 'رفض نتائج الجودة' },
    own[0].code,
    'technical'
  );
  return own;
}

export interface VariationInput {
  projectId: string;
  description: string;
  costImpact: number;
  /** PRJ-07: the cost to the company, when not the same as the sales value (costImpact). */
  budgetImpact?: number;
  timeImpactDays: number;
  paymentSchedule?: Project['paymentTerms'];
  spread?: boolean;
  /** A BOQ line's new quantity, or a new line. */
  boqLines?: VariationBoqInput[];
}

export type VariationBoqInput =
  | { boqItemId: string; qty: number }
  | { system: SystemId; name: string; brand?: string; model: string; qty: number; unitCost?: number };

/** PRJ-07: the BOQ changes of a variation, checked against the project as it is now. */
function variationBoq(p: Project, input: VariationBoqInput[] | undefined): VariationBoqLine[] | undefined {
  if (!input?.length) return undefined;
  const lines = input.map((l): VariationBoqLine => {
    if ('boqItemId' in l) {
      const item = p.boqItems.find((i) => i.id === l.boqItemId);
      if (!item) throw new Error('projects.variation.boqItem');
      return { boqItemId: item.id, name: item.name, model: item.model, from: item.qty, qty: l.qty };
    }
    if (!(l.qty >= 1) || !l.name.trim() || !l.model.trim()) throw new Error('projects.variation.boqItem');
    const model = l.model.trim();
    return {
      system: l.system,
      name: { en: l.name.trim(), ar: l.name.trim() },
      brand: l.brand?.trim() ?? '',
      model,
      unitCost: catalog.find((c) => c.model.toLowerCase() === model.toLowerCase())?.unitCost ?? l.unitCost ?? 0,
      from: 0,
      qty: l.qty
    };
  });
  assertBoqCovers(p, changedBoq(p, 'new', lines));
  return lines;
}

/** A line taken out stays at zero: progress and plans already recorded point to it. */
function changedBoq(p: Project, variationId: string, lines: VariationBoqLine[]): Project['boqItems'] {
  const items = p.boqItems.map((i) => ({ ...i }));
  lines.forEach((l, k) => {
    const item = l.boqItemId ? items.find((i) => i.id === l.boqItemId) : undefined;
    if (item) item.qty = l.qty;
    else if (!l.boqItemId && l.system)
      items.push({
        id: `${variationId}-${k}`,
        system: l.system,
        name: l.name,
        brand: l.brand ?? '',
        model: l.model,
        qty: l.qty,
        unitCost: l.unitCost ?? 0,
        margin: 0
      });
  });
  return items;
}

/** Material already asked for (less what came back) stays inside the changed BOQ, for the lines that shrink. */
function assertBoqCovers(p: Project, items: Project['boqItems']) {
  const was = boqRemaining(p, [], []);
  const total = boqRemaining({ id: p.id, boqItems: items }, [], []);
  boqRemaining({ id: p.id, boqItems: items }, materialRequests, stockReturns).forEach((left, model) => {
    if (left < 0 && (total.get(model) ?? 0) < (was.get(model) ?? 0)) throw new Error('projects.variation.boqRequested');
  });
}

/** The approved change reaches the BOQ, and the version before it is kept. Material limits follow the new one. */
function applyBoq(p: Project, variation: Variation, actorId: string) {
  if (!variation.boqLines?.length) return;
  const items = changedBoq(p, variation.id, variation.boqLines);
  assertBoqCovers(p, items);
  const version = (p.boqRevisions?.length ?? 0) + 1;
  p.boqRevisions = [
    {
      version,
      variationId: variation.id,
      variationCode: variation.code,
      at: now(),
      by: actorId,
      items: p.boqItems
    },
    ...(p.boqRevisions ?? [])
  ];
  p.boqItems = items;
  recordChange({
    actorId,
    subject: 'boq',
    kind: 'change',
    projectId: p.id,
    recordId: p.id,
    recordCode: p.code,
    field: 'version',
    from: String(version),
    to: String(version + 1),
    reason: variation.code
  });
}

export function createVariation(input: VariationInput, actorId: string): Variation {
  const p = projectOf(input.projectId);
  if (input.paymentSchedule) newTerms(p, input.paymentSchedule);
  const boqLines = variationBoq(p, input.boqLines);
  const needsApproval =
    input.costImpact !== 0 ||
    (input.budgetImpact ?? 0) !== 0 ||
    input.timeImpactDays !== 0 ||
    Boolean(input.paymentSchedule) ||
    Boolean(boqLines);
  const variation: Variation = {
    id: `var-${nextSerial()}`,
    code: nextCode('variation'),
    projectId: p.id,
    by: actorId,
    description: { en: input.description.trim(), ar: input.description.trim() },
    costImpact: input.costImpact,
    ...(input.budgetImpact !== undefined ? { budgetImpact: input.budgetImpact } : {}),
    timeImpactDays: input.timeImpactDays,
    paymentSchedule: input.paymentSchedule,
    ...(input.spread ? { spread: true } : {}),
    ...(boqLines ? { boqLines } : {}),
    status: needsApproval ? 'gmPending' : 'approved',
    version: 1,
    history: [],
    steps: needsApproval
      ? ([
          { stage: 'gm', status: 'pending' },
          ...(input.paymentSchedule
            ? [
                { stage: 'accounts', status: 'pending' as const },
                { stage: 'sales', status: 'pending' as const },
                { stage: 'customer', status: 'pending' as const }
              ]
            : [])
        ] as Variation['steps'])
      : []
  };
  p.variations.unshift(variation);
  if (!needsApproval) applyVariation(p, variation, actorId);
  log(
    p,
    actorId,
    { en: `created variation ${variation.code}`, ar: `أنشأ أمر التغيير ${variation.code}` },
    variation.code,
    'projects'
  );
  return variation;
}

/**
 * An approved variation changes the contract value and adds a budget adjustment; the baseline never changes:
 * current budget = baseline + approved adjustments.
 */
function applyVariation(project: Project, variation: Variation, actorId = 'system') {
  applyBoq(project, variation, actorId);
  project.value += variation.costImpact;
  // PRJ-07: the budget moves by the cost (given apart, else the sales value); a reduction lowers it too.
  const amount = variation.budgetImpact ?? variation.costImpact;
  if (amount !== 0) {
    freezeBaseline(project, actorId);
    const before = budgetFigures(project).current;
    project.budgetAdjustments = [
      ...(project.budgetAdjustments ?? []),
      {
        id: `adj-${nextSerial()}`,
        variationId: variation.id,
        variationCode: variation.code,
        amount,
        approvedAt: now(),
        approvedBy: actorId
      }
    ];
    recordChange({
      actorId,
      subject: 'budget',
      kind: 'change',
      projectId: project.id,
      recordId: project.id,
      recordCode: project.code,
      field: 'current',
      from: before,
      to: budgetFigures(project).current,
      reason: `${variation.code} v${variation.version} · ${variation.description.en}`
    });
  }
  project.endDate = new Date(new Date(project.endDate).getTime() + variation.timeImpactDays * DAY).toISOString();
  if (variation.paymentSchedule) project.paymentTerms = newTerms(project, variation.paymentSchedule);
  else if (amount > 0 && !(variation.spread && hasOpenTerm(project))) {
    // FIN-11: an increase is billed on its own; issued invoices and the original schedule stay as they are.
    project.paymentTerms = [
      ...project.paymentTerms,
      {
        id: `term-${variation.id}`,
        label: { en: `Variation ${variation.code}`, ar: `أمر تغيير ${variation.code}` },
        percent: 0,
        amount
      }
    ];
  }
}

/** FIN-11: a scheduled installment not billed in full yet takes its part of the change by itself. */
const hasOpenTerm = (p: Project) =>
  [
    ...openInstallments(
      p.value,
      p.paymentTerms,
      invoices.filter((i) => i.projectId === p.id),
      0
    ).keys()
  ].some((i) => p.paymentTerms[i].amount === undefined);

/** A variation's payment schedule on the project; it never drops an installment already billed. */
function newTerms(project: Project, schedule: Project['paymentTerms']): Project['paymentTerms'] {
  const terms = replaceSchedule(
    project.paymentTerms,
    schedule,
    invoices.filter((i) => i.projectId === project.id)
  );
  if (!terms) throw new Error('projects.variation.billedTerm');
  return terms;
}

export function reviewVariation(
  projectId: string,
  variationId: string,
  stage: Variation['steps'][number]['stage'],
  approve: boolean,
  actorId: string,
  comment?: string
): Variation {
  const p = projectOf(projectId);
  const variation = must(
    p.variations.find((item) => item.id === variationId),
    'Variation'
  );
  // Each step belongs to its own department, so one person cannot clear the whole chain.
  const expectedRole = variationApprovers[stage];
  const role = roleOfUser(actorId);
  if (!role || !expectedRole.includes(role)) throw new Error('projects.variation.wrongApprover');
  // A rejection needs a reason; the customer's approval needs a record of how it was given (email, signed form…).
  if ((!approve || stage === 'customer') && !comment?.trim()) throw new Error('projects.variation.reasonRequired');
  // B2: nobody approves a variation they raised or revised, at any step.
  if ([variation.by, ...(variation.makers ?? [])].includes(actorId)) throw new Error('projects.variation.own');
  const step = must(
    variation.steps.find((item) => item.stage === stage),
    'Variation step'
  );
  if (step.status !== 'pending' || variation.status !== `${stage}Pending`)
    throw new Error('projects.variation.wrongStage');
  Object.assign(step, { status: approve ? 'approved' : 'rejected', by: actorId, at: now(), comment: comment?.trim() });
  recordChange({
    actorId,
    subject: 'variation',
    kind: approve ? 'approved' : 'rejected',
    projectId: p.id,
    recordId: variation.id,
    recordCode: variation.code,
    field: stage,
    to: variation.costImpact,
    reason: comment?.trim() || undefined
  });
  log(
    p,
    actorId,
    approve
      ? { en: `approved variation ${variation.code} (${stage})`, ar: `اعتمد أمر التغيير ${variation.code} (${stage})` }
      : { en: `rejected variation ${variation.code} (${stage})`, ar: `رفض أمر التغيير ${variation.code} (${stage})` },
    variation.code,
    'projects'
  );
  if (!approve) {
    variation.status = 'rejected';
    return variation;
  }
  const next = variation.steps.find((item) => item.status === 'pending');
  if (next) variation.status = `${next.stage}Pending` as Variation['status'];
  else {
    variation.status = 'approved';
    applyVariation(p, variation, actorId);
  }
  return variation;
}

export function updateVariation(
  projectId: string,
  variationId: string,
  input: VariationInput,
  actorId: string
): Variation {
  const p = projectOf(projectId);
  const variation = must(
    p.variations.find((item) => item.id === variationId),
    'Variation'
  );
  // An approved variation is already in the contract value; a further change is a new variation.
  if (variation.status === 'approved') throw new Error('projects.variation.alreadyApproved');
  if (input.paymentSchedule) newTerms(p, input.paymentSchedule);
  const boqLines = variationBoq(p, input.boqLines);
  variation.history.unshift({
    version: variation.version,
    description: variation.description,
    costImpact: variation.costImpact,
    timeImpactDays: variation.timeImpactDays,
    paymentSchedule: variation.paymentSchedule,
    ...(variation.boqLines ? { boqLines: variation.boqLines } : {}),
    changedAt: now(),
    changedBy: actorId
  });
  Object.assign(variation, {
    description: { en: input.description.trim(), ar: input.description.trim() },
    costImpact: input.costImpact,
    budgetImpact: input.budgetImpact,
    timeImpactDays: input.timeImpactDays,
    paymentSchedule: input.paymentSchedule,
    spread: input.spread || undefined,
    boqLines,
    version: variation.version + 1,
    makers: [...new Set([...(variation.makers ?? []), actorId])],
    status: 'gmPending',
    steps: [
      { stage: 'gm', status: 'pending' },
      ...(input.paymentSchedule
        ? [
            { stage: 'accounts', status: 'pending' },
            { stage: 'sales', status: 'pending' },
            { stage: 'customer', status: 'pending' }
          ]
        : [])
    ]
  });
  log(
    p,
    actorId,
    {
      en: `revised variation ${variation.code} to v${variation.version}`,
      ar: `عدّل أمر التغيير ${variation.code} إلى الإصدار ${variation.version}`
    },
    variation.code,
    'projects'
  );
  return variation;
}
