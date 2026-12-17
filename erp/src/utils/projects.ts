import { defaultProjectTemplates, type ProjectTemplate } from '../config/settingsDefaults';
import type { Health, L, SystemId } from '../types/domain';
import type {
  Checklist,
  CostPosting,
  Project,
  ProjectBudget,
  ProjectMilestone,
  ProjectPhase,
  ProgressArea,
  ProjectStatus
} from '../types/operations';

const DAY = 86_400_000;

/** The template's phases over the project's dates: each starts when the last phase it waits for ends. */
export function buildPhases(
  id: string,
  start: string,
  end: string,
  progress: number,
  template: ProjectTemplate = defaultProjectTemplates[0]
): ProjectPhase[] {
  const t0 = new Date(start).getTime();
  const ends: number[] = [];
  template.phases.forEach((ph) => ends.push(Math.max(0, ...ph.after.map((k) => ends[k])) + ph.share));
  const perShare = (new Date(end).getTime() - t0) / Math.max(...ends);
  const at = (shares: number) => new Date(t0 + perShare * shares).toISOString();
  return withPhaseProgress(
    template.phases.map((ph, i) => ({
      id: `${id}-ph${i + 1}`,
      name: ph.name,
      start: at(ends[i] - ph.share),
      end: at(ends[i]),
      progress: 0,
      dependsOn: ph.after.map((k) => `${id}-ph${k + 1}`),
      share: ph.share,
      ...(ph.materials ? { materials: true } : {})
    })),
    progress
  );
}

/** Fills the phases in order from the project's overall progress. */
export function withPhaseProgress(phases: ProjectPhase[], progress: number): ProjectPhase[] {
  const total = phases.reduce((sum, ph) => sum + (ph.share ?? 1), 0) || 1;
  let spent = 0;
  return phases.map((ph) => {
    const share = (ph.share ?? 1) / total;
    const value = Math.round(Math.max(0, Math.min(100, ((progress / 100 - spent) / share) * 100)));
    spent += share;
    return { ...ph, progress: value };
  });
}

export function buildMilestones(
  id: string,
  phases: ProjectPhase[],
  template: ProjectTemplate = defaultProjectTemplates[0]
): ProjectMilestone[] {
  return template.phases
    .flatMap((ph, i) => (ph.milestone ? [{ name: ph.milestone, phase: phases[i] }] : []))
    .map(({ name, phase }, i) => ({
      id: `${id}-ms${i + 1}`,
      name,
      date: phase.end,
      done: phase.progress >= 100
    }))
    .sort((x, y) => x.date.localeCompare(y.date));
}

const floors: L[] = [
  { en: 'Ground floor', ar: 'الدور الأرضي' },
  { en: 'First floor', ar: 'الدور الأول' },
  { en: 'Second floor', ar: 'الدور الثاني' }
];

const zones: L[] = [
  { en: 'Reception', ar: 'الاستقبال' },
  { en: 'Offices', ar: 'المكاتب' },
  { en: 'Service core', ar: 'منطقة الخدمات' }
];

export function buildAreas(id: string, systems: SystemId[], progress: number): ProgressArea[] {
  return systems.flatMap((system, si) =>
    floors.map((floor, fi) => ({
      id: `${id}-a${si}-${fi}`,
      system,
      floor,
      zone: zones[(si + fi) % zones.length],
      percent:
        progress >= 100 ? 100 : Math.max(0, Math.min(100, Math.round(progress + (fi - 1) * 9 + ((si % 3) - 1) * 6)))
    }))
  );
}

/** Cost plan from the BOQ material cost and the contract value. */
export function buildBudget(material: number, value: number, spent: number): ProjectBudget {
  const labor = Math.round(value * 0.08);
  const subcontract = Math.round(value * 0.03);
  const other = Math.round(value * 0.02);
  return {
    material: Math.round(material),
    labor,
    subcontract,
    other,
    laborActual: Math.round(labor * spent),
    subcontractActual: Math.round(subcontract * spent * 0.9),
    otherActual: Math.round(other * spent * 1.05)
  };
}

export function projectProgress(p: Pick<Project, 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>): number {
  if (!p.progressSubmissions)
    return p.areas.length ? Math.round(p.areas.reduce((s, a) => s + a.percent, 0) / p.areas.length) : 0;
  const approved = p.areas.map(
    (area) =>
      p
        .progressSubmissions!.filter((r) => r.areaId === area.id && r.status === 'approved')
        .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]?.reportedPercent ?? 0
  );
  return approved.length ? Math.round(approved.reduce((sum, value) => sum + value, 0) / approved.length) : 0;
}

/**
 * Approved progress as it stood at `time`: per area, the latest approved report among those approved by then. Without
 * report history the current figure is used (so nothing is recognized in a past period).
 */
export function progressAt(
  p: Pick<Project, 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>,
  time: number
): number {
  if (!p.progressSubmissions) return projectProgress(p);
  const values = p.areas.map(
    (area) =>
      p
        .progressSubmissions!.filter(
          (r) =>
            r.areaId === area.id && r.status === 'approved' && new Date(r.reviewedAt ?? r.reportedAt).getTime() < time
        )
        .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]?.reportedPercent ?? 0
  );
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
}

/**
 * Revenue recognized in a period (KPI definitions, the base of both margins): contract value (net of VAT) × the
 * approved progress made between the period start and end.
 */
export function recognizedIn(
  list: (Pick<Project, 'value' | 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>)[],
  period: { start: number; end: number }
): number {
  const total = list.reduce(
    (s, p) => s + (p.value * (progressAt(p, period.end) - progressAt(p, period.start))) / 100,
    0
  );
  return Math.round(total * 100) / 100;
}

export function systemProgress(
  p: Pick<Project, 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>,
  system: SystemId
): number {
  const list = p.areas.filter((a) => a.system === system);
  if (!p.progressSubmissions)
    return list.length ? Math.round(list.reduce((s, a) => s + a.percent, 0) / list.length) : 0;
  const values = list.map(
    (area) =>
      p
        .progressSubmissions!.filter((r) => r.areaId === area.id && r.status === 'approved')
        .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]?.reportedPercent ?? 0
  );
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
}

/** Keeps health honest: compares actual progress with where the schedule says it should be. */
export function healthOf(
  p: Pick<Project, 'status' | 'startDate' | 'endDate' | 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>
): Health {
  if (p.status === 'completed') return 'onTrack';
  const start = new Date(p.startDate).getTime();
  const end = new Date(p.endDate).getTime();
  const planned = Math.max(0, Math.min(100, ((Date.now() - start) / Math.max(end - start, DAY)) * 100));
  const gap = planned - projectProgress(p);
  return gap > 18 ? 'delayed' : gap > 8 ? 'atRisk' : 'onTrack';
}

export function daysLate(p: Pick<Project, 'status' | 'endDate'>): number {
  if (p.status === 'completed') return 0;
  return Math.max(0, Math.round((Date.now() - new Date(p.endDate).getTime()) / DAY));
}

/** Material spend from postings only: what Phase 3 Accounts will read. */
function materialActual(projectId: string, postings: CostPosting[]): number {
  return postings.filter((c) => c.projectId === projectId).reduce((s, c) => s + c.amount, 0);
}

/** A mandatory test item that has not passed, with the checklist it belongs to. */
export interface TestBlocker {
  checklistId: string;
  checklistCode: string;
  system: SystemId;
  itemId: string;
  label: L;
  state: 'pending' | 'fail';
}

/** Mandatory test items on a project that have not passed. Any one of them blocks completion and handover. */
export function mandatoryTestBlockers(lists: Checklist[], projectId: string): TestBlocker[] {
  return lists
    .filter((c) => c.projectId === projectId)
    .flatMap((c) =>
      c.items
        .filter((i) => i.mandatory && i.state !== 'pass')
        .map((i) => ({
          checklistId: c.id,
          checklistCode: c.code,
          system: c.system,
          itemId: i.id,
          label: i.label,
          state: i.state as 'pending' | 'fail'
        }))
    );
}

/**
 * Recognized revenue = approved progress x contract value (net of VAT).
 * Progress is the PM-recorded progress until a certification step exists. Per Finance policy, to be confirmed.
 */
export function recognizedRevenue(
  p: Pick<Project, 'value' | 'areas'> & Partial<Pick<Project, 'progressSubmissions'>>
): number {
  return Math.round((p.value * projectProgress(p)) / 100);
}

export function qcApproved(lists: Checklist[], projectId: string): boolean {
  const own = lists.filter((c) => c.projectId === projectId && c.kind === 'testing');
  return own.length > 0 && own.every((c) => c.reviewStatus === 'approved');
}

/** The working estimate by category, summed. */
const estimateTotal = (b: ProjectBudget) => b.material + b.labor + b.subcontract + b.other;

/**
 * Baseline (frozen at registration), approved changes (variations) and the current budget = baseline + approved
 * changes. Older records without a baseline use the estimate as their baseline.
 */
export function budgetFigures(p: Pick<Project, 'budget' | 'budgetBaseline' | 'budgetAdjustments'>) {
  const baseline = p.budgetBaseline?.total ?? estimateTotal(p.budget);
  const approvedChanges = (p.budgetAdjustments ?? []).reduce((s, a) => s + a.amount, 0);
  return { baseline, approvedChanges, current: baseline + approvedChanges };
}

export function financials(p: Project, postings: CostPosting[]) {
  const material = materialActual(p.id, postings);
  const labor = p.budget.laborActual;
  const other = p.budget.subcontractActual + p.budget.otherActual;
  const advance = (p.value * (p.paymentTerms[0]?.percent ?? 30)) / 100;
  const cost = material + labor + other;
  const { approvedChanges, current } = budgetFigures(p);
  const forecast =
    Math.max(material, p.budget.material) +
    Math.max(labor, p.budget.labor) +
    Math.max(other, p.budget.subcontract + p.budget.other + approvedChanges);
  return {
    contractValue: p.value,
    /** Verified receipts only, net of VAT. */
    cashCollected: p.received,
    recognizedRevenue: recognizedRevenue(p),
    approvedProgress: projectProgress(p),
    advance,
    received: p.received,
    outstanding: p.value - p.received,
    material,
    labor,
    other,
    cost,
    margin: p.value > 0 ? ((p.value - forecast) / p.value) * 100 : 0,
    /** Current budget: baseline + approved variations. */
    budget: current
  };
}

export const statusForCaseIndex = (idx: number): ProjectStatus =>
  idx <= 9 ? 'planning' : idx <= 11 ? 'execution' : idx === 12 ? 'testing' : idx === 13 ? 'handover' : 'completed';
