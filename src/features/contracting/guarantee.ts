import type { Guarantee, GuaranteeInput, GuaranteeStatus } from '../../types/contracting';
import { guaranteeKinds } from '../../types/contracting';
import { round2 } from '../../utils/money';
import { daysBetween, isDay } from './calendar';

/**
 * Letters of guarantee (خطابات الضمان): the bank guarantees the company hands its clients (performance, advance
 * payment, retention) and tender boards (bid bonds). Pure, so the mock API and the screens agree on every status and
 * total.
 *
 * - A guarantee can be called by its beneficiary from its issue date to its expiry date. One still recorded as active
 *   after its expiry is shown as expired: nobody can claim it any more, though the bank keeps the cash margin until
 *   its release is recorded.
 * - Within 30 days of the expiry it is "expiring soon": time to ask the beneficiary for its release, or the bank to
 *   extend it.
 * - The bank holds a cash margin against it: a percent of its amount.
 * - A bid bond is issued for a tender (an opportunity not won yet), so it may stand without a project; every other kind
 *   secures a project's contract.
 * - Only an active guarantee changes: extended to a later expiry, released, claimed (no more than its amount, while it
 *   is still valid) or cancelled. Released, claimed and cancelled are final.
 */

/** A guarantee this close to its expiry (days) is flagged. */
export const EXPIRY_WARNING_DAYS = 30;

/** Rounding slack for amounts kept to two decimals. */
const EPS = 0.004;

/** Where a guarantee stands on `today`, and the margin the bank holds against it. */
export function guaranteeState(
  g: Pick<Guarantee, 'status' | 'expiryDate' | 'amount' | 'marginPercent'>,
  today: string
): { effectiveStatus: GuaranteeStatus; daysToExpiry: number; expiringSoon: boolean; margin: number } {
  const daysToExpiry = daysBetween(today, g.expiryDate);
  const effectiveStatus: GuaranteeStatus = g.status === 'active' && daysToExpiry < 0 ? 'expired' : g.status;
  return {
    effectiveStatus,
    daysToExpiry,
    expiringSoon: effectiveStatus === 'active' && daysToExpiry <= EXPIRY_WARNING_DAYS,
    margin: round2((g.amount * g.marginPercent) / 100)
  };
}

export interface GuaranteeTotals {
  /** What beneficiaries could still claim: the guarantees active today. */
  exposure: number;
  active: number;
  /** Cash margins the bank holds: every guarantee whose release is not recorded yet, expired or not. */
  marginHeld: number;
  /** Active guarantees running out within 30 days. */
  expiring: number;
  expiringAmount: number;
  /** Past their expiry with no release recorded: to be closed with the bank. */
  expired: number;
}

export function guaranteeTotals(
  list: Pick<Guarantee, 'status' | 'expiryDate' | 'amount' | 'marginPercent'>[],
  today: string
): GuaranteeTotals {
  const totals: GuaranteeTotals = { exposure: 0, active: 0, marginHeld: 0, expiring: 0, expiringAmount: 0, expired: 0 };
  for (const g of list) {
    const state = guaranteeState(g, today);
    if (g.status === 'active') totals.marginHeld += state.margin;
    if (state.effectiveStatus === 'expired') totals.expired += 1;
    if (state.effectiveStatus !== 'active') continue;
    totals.active += 1;
    totals.exposure += g.amount;
    if (state.expiringSoon) {
      totals.expiring += 1;
      totals.expiringAmount += g.amount;
    }
  }
  return {
    ...totals,
    exposure: round2(totals.exposure),
    marginHeld: round2(totals.marginHeld),
    expiringAmount: round2(totals.expiringAmount)
  };
}

/** What is wrong with a guarantee being registered on `today` (a translation key), if anything. */
export function guaranteeProblem(g: GuaranteeInput, today: string): string | undefined {
  if (!guaranteeKinds.includes(g.kind)) return 'contracting.lg.err.kind';
  if (!String(g.bankName ?? '').trim()) return 'contracting.lg.err.bank';
  if (!String(g.bankReference ?? '').trim()) return 'contracting.lg.err.reference';
  if (!String(g.beneficiary ?? '').trim()) return 'contracting.lg.err.beneficiary';
  if (g.kind !== 'bidBond' && !g.projectId) return 'contracting.lg.err.project';
  if (g.kind !== 'bidBond' && g.dealId) return 'contracting.lg.err.deal';
  if (!(Number(g.amount) > 0)) return 'contracting.lg.err.amount';
  if (!isDay(g.issueDate) || g.issueDate > today) return 'contracting.lg.err.issueDate';
  if (!isDay(g.expiryDate) || g.expiryDate <= g.issueDate) return 'contracting.lg.err.expiryDate';
  const margin = Number(g.marginPercent);
  if (!Number.isFinite(margin) || margin < 0 || margin > 100) return 'contracting.lg.err.margin';
  return undefined;
}

type Live = Pick<Guarantee, 'status' | 'issueDate' | 'expiryDate' | 'amount'>;

/** A later expiry for an active guarantee (one that ran out may be extended too, when the bank agrees). */
export function extensionProblem(g: Live, expiryDate: string): string | undefined {
  if (g.status !== 'active') return 'contracting.lg.err.notActive';
  if (!isDay(expiryDate) || expiryDate <= g.expiryDate) return 'contracting.lg.err.extension';
  return undefined;
}

/** The beneficiary handed it back (or the bank confirmed its release) on `date`, by `today` at the latest. */
export function releaseProblem(g: Live, date: string, today: string): string | undefined {
  if (g.status !== 'active') return 'contracting.lg.err.notActive';
  if (!isDay(date) || date < g.issueDate || date > today) return 'contracting.lg.err.releaseDate';
  return undefined;
}

/** The beneficiary called it on `date`: while it was valid, for no more than its amount. */
export function claimProblem(g: Live, amount: number, date: string, today: string): string | undefined {
  if (g.status !== 'active') return 'contracting.lg.err.notActive';
  if (!isDay(date) || date < g.issueDate || date > today) return 'contracting.lg.err.claimDate';
  if (date > g.expiryDate) return 'contracting.lg.err.claimExpired';
  if (!(amount > 0) || amount > g.amount + EPS) return 'contracting.lg.err.claimAmount';
  return undefined;
}
