import type { BoqItem } from '../../types/domain';
import type { PaymentMilestone } from '../../types/records';
import type { ProgressArea, ProgressSubmission } from '../../types/operations';
import type { IpcCarry, IpcFigures, IpcLine, IpcLineFigures, PaymentCertificate } from '../../types/contracting';
import { round2 } from '../../utils/money';
import { termKind } from '../finance/installments';
import { addDays, isDay } from './calendar';

/**
 * Interim payment certificates (IPC, المستخلص): the monthly valuation a contractor submits to the consultant. Pure,
 * so the mock API and the screen work out the same figures (the screen recalculates while a draft is edited).
 *
 * - Each line is valued cumulatively: the quantity measured to date at the line's rate. "Previous" is what the last
 *   certified certificate valued the line at, and this period is the difference, so previous + this always equals
 *   the cumulative to the fils (quantities are kept to two decimals, like money).
 * - Retention is held on the cumulative gross; this certificate holds what the cumulative retention adds to what the
 *   earlier ones held. Lowering the percent (to release half at taking-over, say) releases the difference.
 * - The project's advance payment is recovered at the recovery percent of the cumulative gross, never more than the
 *   advance itself.
 * - Back-charges and penalties are deducted in the period they are entered.
 * - What earlier certificates claimed and the consultant did not certify is claimed again (`carried`), as in the
 *   usual "total to date less previously certified" form.
 * - VAT is charged at the client's rate on the amount due.
 */

/** UAE practice: 10% of the work is held until taking-over (half) and the end of the defects liability period. */
export const DEFAULT_RETENTION_PERCENT = 10;

/** Rounding slack for quantities and amounts kept to two decimals. */
const EPS = 0.004;

const sum = (values: readonly number[]) => values.reduce((s, v) => s + v, 0);

export type IpcCalcInput = Pick<
  PaymentCertificate,
  'lines' | 'retentionPercent' | 'advanceRecoveryPercent' | 'advanceAmount' | 'vatRate' | 'deductions' | 'carry'
>;

export function ipcLineFigures(line: IpcLine): IpcLineFigures {
  const cumulativeAmount = round2(line.cumulativeQty * line.unitRate);
  const previousAmount = round2(line.previousAmount);
  return {
    previousAmount,
    cumulativeAmount,
    thisQty: round2(line.cumulativeQty - line.previousQty),
    thisAmount: round2(cumulativeAmount - previousAmount)
  };
}

export function ipcFigures(c: IpcCalcInput): IpcFigures {
  const lines = c.lines.map(ipcLineFigures);
  const grossCumulative = round2(sum(lines.map((l) => l.cumulativeAmount)));
  const grossPrevious = round2(sum(lines.map((l) => l.previousAmount)));
  const grossThis = round2(grossCumulative - grossPrevious);
  const retentionCumulative = round2((grossCumulative * c.retentionPercent) / 100);
  const retentionPrevious = round2(c.carry.retention);
  const retentionThis = round2(retentionCumulative - retentionPrevious);
  const advanceCumulative = round2(Math.min(c.advanceAmount, (grossCumulative * c.advanceRecoveryPercent) / 100));
  const advancePrevious = round2(c.carry.advanceRecovery);
  const advanceThis = round2(advanceCumulative - advancePrevious);
  const deductions = round2(sum(c.deductions.map((d) => d.amount)));
  const net = round2(grossThis - retentionThis - advanceThis - deductions);
  const carried = round2(c.carry.uncertified);
  const due = round2(net + carried);
  const vat = round2((due * c.vatRate) / 100);
  return {
    lines,
    grossCumulative,
    grossPrevious,
    grossThis,
    retentionCumulative,
    retentionPrevious,
    retentionThis,
    advanceCumulative,
    advancePrevious,
    advanceThis,
    deductions,
    net,
    carried,
    due,
    vat,
    total: round2(due + vat)
  };
}

/**
 * The rule a line breaks, as a message key. The cumulative quantity never goes below what was already certified, nor
 * past the approved quantity (contract plus approved variations). A variation may cut a line below what was
 * certified: the line then stays at the certified quantity and nothing more is claimed on it.
 */
export function ipcLineProblem(
  line: Pick<IpcLine, 'approvedQty' | 'previousQty' | 'cumulativeQty'>
): string | undefined {
  if (!Number.isFinite(line.cumulativeQty) || line.cumulativeQty < line.previousQty - EPS)
    return 'contracting.ipc.err.belowPrevious';
  if (line.cumulativeQty > Math.max(line.approvedQty, line.previousQty) + EPS)
    return 'contracting.ipc.err.overApproved';
  return undefined;
}

const isPercent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;

/** The first rule a certificate breaks, as a message key; undefined when it may be saved. */
export function ipcProblem(c: IpcCalcInput & Pick<PaymentCertificate, 'periodFrom' | 'periodTo'>): string | undefined {
  if (!isDay(c.periodFrom) || !isDay(c.periodTo) || c.periodTo < c.periodFrom) return 'contracting.ipc.err.period';
  if (!isPercent(c.retentionPercent) || !isPercent(c.advanceRecoveryPercent)) return 'contracting.ipc.err.percent';
  for (const line of c.lines) {
    const problem = ipcLineProblem(line);
    if (problem) return problem;
  }
  if (c.deductions.some((d) => !d.label.trim() || !(d.amount > 0))) return 'contracting.ipc.err.deduction';
  return undefined;
}

/**
 * How much of a BOQ line the site has done, as the Project Manager approved it: the measured quantity of the approved
 * progress reports on the line, else the approved percent of its trade's areas applied to its quantity.
 */
export function progressQty(
  item: Pick<BoqItem, 'id' | 'system' | 'qty'>,
  submissions: readonly ProgressSubmission[],
  areas: readonly ProgressArea[]
): number {
  const measured = sum(
    submissions.filter((s) => s.status === 'approved' && s.boqItemId === item.id).map((s) => s.executedQty ?? 0)
  );
  if (measured > 0) return measured;
  const trade = areas.filter((a) => a.system === item.system);
  if (trade.length === 0) return 0;
  return (item.qty * sum(trade.map((a) => a.percent))) / trade.length / 100;
}

/** Where a new certificate starts a line: the approved progress, never below what was certified, never past approval. */
export function defaultCumulativeQty(progress: number, previousQty: number, approvedQty: number): number {
  return round2(Math.max(previousQty, Math.min(progress, approvedQty)));
}

/** The project's advance payment: its advance installments (finance/installments.ts `termKind`); 0 when none. */
export function projectAdvance(value: number, terms: readonly PaymentMilestone[]): number {
  const fixed = sum(terms.map((t) => t.amount ?? 0));
  return round2(
    sum(terms.map((t, i) => (termKind(terms, i) === 'advance' ? (t.amount ?? ((value - fixed) * t.percent) / 100) : 0)))
  );
}

/** The recovery percent that recovers the whole advance by the time all the work is certified. */
export function defaultRecoveryPercent(advance: number, value: number): number {
  return value > 0 ? round2(Math.min(100, (advance / value) * 100)) : 0;
}

/**
 * What the certified certificates before this one hand on, oldest first: the retention and advance recovery to date
 * of the last one, and whatever the consultant certified below the claims, which is claimed again.
 */
export function carryFrom(earlier: readonly (IpcCalcInput & Pick<PaymentCertificate, 'certifiedNet'>)[]): IpcCarry {
  if (earlier.length === 0) return { retention: 0, advanceRecovery: 0, uncertified: 0 };
  const figures = earlier.map(ipcFigures);
  const last = figures[figures.length - 1];
  return {
    retention: last.retentionCumulative,
    advanceRecovery: last.advanceCumulative,
    uncertified: round2(sum(figures.map((f) => f.net)) - sum(earlier.map((c) => c.certifiedNet ?? 0)))
  };
}

/** A certificate's period starts the day after the previous one ended. */
export const nextPeriodFrom = (previousTo: string): string => addDays(previousTo, 1);
