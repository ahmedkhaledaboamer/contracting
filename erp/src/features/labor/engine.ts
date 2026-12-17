import type { L } from '../../types/domain';
import type { LaborCostEntry, LaborRateSource, Project, TeamRole } from '../../types/operations';
import { laborCosts } from '../../data/costing';
import { employees } from '../../data/employees';
import { profileOf } from '../../data/hr';
import { projects } from '../../data/projects';
import { teamByRole } from '../../data/team';
import { defaultLaborRates, MONTHLY_PAID_HOURS } from '../../config/laborRates';
import { roleOfUser } from '../../lib/permissions';
import { must, nextSerial } from '../engineUtils';
import { nextCode } from '../../data/settings';
import { teamBlocker } from '../projects/team';

/**
 * Labour timesheets (proposal p.23, "direct labour: cost of hours recorded per policy"). The Project Manager,
 * Technical Manager or a site engineer logs hours; the Project Manager approves them, which posts the cost to the
 * project and to the ledger (Dr project labour / Cr salaries), or rejects them with a reason.
 */

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const nowIso = () => new Date().toISOString();

/** Who approves timesheet hours: the Project Manager (CEO and GM too), never on hours they logged themselves. */
const LABOR_APPROVERS = ['projectManager', 'ceo', 'gm'] as const;

const roleOfActor = (actorId: string) => roleOfUser(actorId);

function teamRoleOf(employeeId: string): TeamRole | undefined {
  return (Object.entries(teamByRole) as [TeamRole, string[]][]).find(([, ids]) => ids.includes(employeeId))?.[0];
}

export interface LaborRate {
  employeeId: string;
  rate: number;
  source: Exclude<LaborRateSource, 'manual'>;
}

/**
 * The employee's hourly cost: monthly salary (basic + allowances from HR) over the paid hours of a month, or the
 * default for their technical role when HR has no salary.
 */
export function laborRateFor(employeeId: string): LaborRate {
  const profile = profileOf(employeeId);
  const monthly = (profile?.basic ?? 0) + (profile?.allowances ?? 0);
  if (monthly > 0) return { employeeId, rate: round2(monthly / MONTHLY_PAID_HOURS), source: 'salary' };
  return { employeeId, rate: defaultLaborRates[teamRoleOf(employeeId) ?? 'other'], source: 'role' };
}

/** Cost rates of the technical and project staff, for the timesheet form. */
export function laborRates(): LaborRate[] {
  return employees.filter((e) => e.dept === 'technical' || e.dept === 'projects').map((e) => laborRateFor(e.id));
}

export interface LaborInput {
  projectId: string;
  employeeId: string;
  date: string;
  hours: number;
  /** Leave out to use the employee's cost rate. */
  rate?: number;
  /** The task the hours were spent on (its code). */
  taskCode?: string;
  note?: string;
}

const projectOf = (id: string): Project =>
  must(
    projects.find((p) => p.id === id),
    'Project'
  );

const entryOf = (id: string) =>
  must(
    laborCosts.find((l) => l.id === id),
    'Labour entry'
  );

function event(p: Project, actorId: string, action: L, target: string) {
  p.events.unshift({ id: `ev-${nextSerial()}`, actorId, action, target, time: nowIso(), dept: 'projects' });
}

/**
 * Logs hours for approval. Refused while the project team awaits the Technical Manager's approval (the same gate as
 * any execution work), for an unknown employee, for a future date, and for hours outside 0–24 a day.
 */
export function submitLabor(input: LaborInput, actorId: string): LaborCostEntry {
  const p = projectOf(input.projectId);
  const blocked = teamBlocker(p);
  if (blocked) throw new Error(blocked);
  if (!employees.some((e) => e.id === input.employeeId)) throw new Error('labour.err.employee');
  if (!(input.hours > 0) || input.hours > 24) throw new Error('labour.err.hours');
  if (!/^\d{4}-\d{2}-\d{2}/.test(input.date) || input.date.slice(0, 10) > nowIso().slice(0, 10))
    throw new Error('labour.err.date');
  const standard = laborRateFor(input.employeeId);
  const manual = input.rate !== undefined && input.rate !== null && round2(input.rate) !== standard.rate;
  const rate = manual ? round2(Number(input.rate)) : standard.rate;
  if (!(rate > 0)) throw new Error('projects.labor.invalid');
  const n = nextSerial();
  const note = input.note?.trim();
  const entry: LaborCostEntry = {
    id: `lab-${n}`,
    code: nextCode('laborCost'),
    projectId: p.id,
    employeeId: input.employeeId,
    date: input.date.slice(0, 10),
    hours: round2(input.hours),
    rate,
    amount: round2(input.hours * rate),
    source: input.taskCode ? 'task' : 'timesheet',
    sourceCode: input.taskCode || undefined,
    note: note ? { en: note, ar: note } : undefined,
    status: 'submitted',
    rateSource: manual ? 'manual' : standard.source,
    submittedBy: actorId,
    submittedAt: nowIso()
  };
  laborCosts.unshift(entry);
  event(p, actorId, { en: `logged ${entry.hours} labour hours`, ar: `سجّل ${entry.hours} ساعة عمل` }, entry.code);
  return entry;
}

/**
 * The Project Manager's decision. Approving posts the hours at once: the project's labour actual goes up and the
 * ledger books Dr project labour / Cr salaries on its next sync. Rejecting needs a reason; nothing is posted.
 */
export function reviewLabor(id: string, approve: boolean, actorId: string, reason?: string): LaborCostEntry {
  const entry = entryOf(id);
  if (entry.status !== 'submitted') throw new Error('labour.err.notPending');
  const role = roleOfActor(actorId);
  if (!role || !(LABOR_APPROVERS as readonly string[]).includes(role)) throw new Error('labour.err.approver');
  if (entry.submittedBy === actorId) throw new Error('labour.err.ownEntry');
  const p = projectOf(entry.projectId);
  if (!approve && (reason ?? '').trim().length < 3) throw new Error('labour.err.reason');
  if (approve) {
    const blocked = teamBlocker(p);
    if (blocked) throw new Error(blocked);
  }
  Object.assign(entry, {
    status: approve ? 'posted' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    rejectReason: approve ? undefined : reason?.trim()
  });
  if (approve) p.budget.laborActual = round2(p.budget.laborActual + entry.amount);
  event(
    p,
    actorId,
    approve
      ? { en: 'approved labour hours and posted the cost', ar: 'اعتمد ساعات العمل ورحّل تكلفتها' }
      : { en: 'rejected labour hours', ar: 'رفض ساعات العمل' },
    entry.code
  );
  return entry;
}

/** Timesheet entries, newest first, optionally for one project. */
export function listLabor(projectId?: string): LaborCostEntry[] {
  return laborCosts.filter((l) => !projectId || l.projectId === projectId);
}
