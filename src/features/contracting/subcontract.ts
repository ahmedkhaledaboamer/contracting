import type {
  SubcontractCertificate,
  SubcontractFigures,
  SubcontractInput,
  SubcontractorInput,
  SubcontractPrevious
} from '../../types/contracting';
import { round2 } from '../../utils/money';
import { daysBetween, isDay } from './calendar';

/**
 * Subcontractors and their certificates (مستخلصات مقاولي الباطن): what the main contractor owes a subcontractor for
 * the work of a period. Pure, so the mock API and the screens work out the same figures.
 *
 * - The work done to date is entered as an amount, or as a percent of the agreement value; this certificate is what
 *   it adds to the last approved one. It never goes below that one, nor past the agreement value.
 * - Retention is held on the cumulative work at the agreement's percent (10% unless agreed otherwise).
 * - The advance paid to the subcontractor (its percent of the value) is recovered at the same percent of the
 *   cumulative work, never more than the advance itself.
 * - Back-charges (materials, labour or damage the main contractor paid for) are deducted in their period.
 * - VAT is added on the net, at the UAE rate: a subcontractor is a registered supplier.
 */

/** Rounding slack for amounts kept to two decimals. */
const EPS = 0.004;

/** A licence or an insurance this close to its expiry (days) is flagged. */
export const DOCUMENT_WARNING_DAYS = 30;

export const DEFAULT_SUBCONTRACT_RETENTION = 10;

const isPercent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;

export type SubcontractCalcInput = Pick<
  SubcontractCertificate,
  'cumulativeAmount' | 'backCharges' | 'agreementValue' | 'retentionPercent' | 'advancePercent' | 'vatRate' | 'previous'
>;

export function subcontractFigures(c: SubcontractCalcInput): SubcontractFigures {
  const cumulativeAmount = round2(c.cumulativeAmount);
  const previousAmount = round2(c.previous.amount);
  const retentionCumulative = round2((cumulativeAmount * c.retentionPercent) / 100);
  const advance = round2((c.agreementValue * c.advancePercent) / 100);
  const advanceCumulative = round2(Math.min(advance, (cumulativeAmount * c.advancePercent) / 100));
  const thisAmount = round2(cumulativeAmount - previousAmount);
  const retentionThis = round2(retentionCumulative - c.previous.retention);
  const advanceThis = round2(advanceCumulative - c.previous.advanceRecovery);
  const backCharges = round2(c.backCharges);
  const net = round2(thisAmount - retentionThis - advanceThis - backCharges);
  const vat = round2((net * c.vatRate) / 100);
  return {
    previousAmount,
    cumulativeAmount,
    thisAmount,
    percentComplete: c.agreementValue > 0 ? round2((cumulativeAmount / c.agreementValue) * 100) : 0,
    retentionCumulative,
    retentionThis,
    advance,
    advanceCumulative,
    advanceThis,
    backCharges,
    net,
    vat,
    total: round2(net + vat)
  };
}

/** The work to date a certificate claims: entered as an amount, or as a percent of the agreement value. */
export const cumulativeOf = (basis: 'amount' | 'percent', value: number, agreementValue: number): number =>
  round2(basis === 'percent' ? (agreementValue * value) / 100 : value);

/** What the approved certificates of an agreement hand on to the next one: the last one's figures to date. */
export function previousOf(approved: readonly SubcontractCalcInput[]): SubcontractPrevious {
  if (approved.length === 0) return { amount: 0, retention: 0, advanceRecovery: 0 };
  const last = subcontractFigures(approved[approved.length - 1]);
  return {
    amount: last.cumulativeAmount,
    retention: last.retentionCumulative,
    advanceRecovery: last.advanceCumulative
  };
}

/** The first rule a certificate breaks, as a message key; undefined when it may be saved. */
export function subcontractProblem(
  c: SubcontractCalcInput & Pick<SubcontractCertificate, 'periodEnd' | 'backChargeNote'>
): string | undefined {
  if (!isDay(c.periodEnd)) return 'contracting.spc.err.periodEnd';
  if (!Number.isFinite(c.cumulativeAmount) || c.cumulativeAmount < c.previous.amount - EPS)
    return 'contracting.spc.err.belowPrevious';
  if (c.cumulativeAmount > c.agreementValue + EPS) return 'contracting.spc.err.overValue';
  if (!Number.isFinite(c.backCharges) || c.backCharges < 0) return 'contracting.spc.err.backCharges';
  if (c.backCharges > 0 && !c.backChargeNote?.trim()) return 'contracting.spc.err.backChargeNote';
  return undefined;
}

/** The first rule an agreement breaks, as a message key. */
export function agreementProblem(a: SubcontractInput): string | undefined {
  if (!String(a.scope ?? '').trim()) return 'contracting.sct.err.scope';
  if (!Array.isArray(a.trades) || a.trades.length === 0) return 'contracting.sct.err.trades';
  if (!(Number(a.value) > 0)) return 'contracting.sct.err.value';
  if (!isPercent(Number(a.retentionPercent)) || !isPercent(Number(a.advancePercent)))
    return 'contracting.sct.err.percent';
  if (!isDay(a.startDate) || !isDay(a.endDate) || a.endDate < a.startDate) return 'contracting.sct.err.dates';
  return undefined;
}

/** The first rule a subcontractor's details break, as a message key. */
export function subcontractorProblem(s: SubcontractorInput): string | undefined {
  if (!s.name?.en?.trim() || !s.name?.ar?.trim()) return 'contracting.sub.err.name';
  if (!Array.isArray(s.trades) || s.trades.length === 0) return 'contracting.sub.err.trades';
  if (!String(s.licenceNo ?? '').trim()) return 'contracting.sub.err.licence';
  if (!isDay(s.licenceExpiry) || !isDay(s.insuranceExpiry)) return 'contracting.sub.err.dates';
  if (!Number.isInteger(Number(s.rating)) || Number(s.rating) < 1 || Number(s.rating) > 5)
    return 'contracting.sub.err.rating';
  return undefined;
}

export type DocumentAlert = 'expired' | 'expiring';

/** A trade licence or an insurance: expired, expiring within 30 days, or in order (undefined). */
export function documentAlert(expiry: string, today: string): DocumentAlert | undefined {
  const left = daysBetween(today, expiry);
  if (left < 0) return 'expired';
  return left <= DOCUMENT_WARNING_DAYS ? 'expiring' : undefined;
}

/** The worse of a subcontractor's two documents. */
export function subcontractorAlert(
  s: Pick<SubcontractorInput, 'licenceExpiry' | 'insuranceExpiry'>,
  today: string
): DocumentAlert | undefined {
  const alerts = [documentAlert(s.licenceExpiry, today), documentAlert(s.insuranceExpiry, today)];
  return alerts.includes('expired') ? 'expired' : alerts.includes('expiring') ? 'expiring' : undefined;
}
