import type { L } from '../../types/domain';
import type { ProfitAndLoss } from '../../types/accounting';

/**
 * UAE-02: UAE Corporate Tax (Federal Decree-Law No. 47 of 2022). Taxable income up to the threshold is taxed at 0%
 * and the rest at 9%. Taxable income starts from the accounting profit of the tax period and adds back the share of
 * each expense that is not deductible, set per expense account in the chart of accounts (fines and penalties 100%,
 * client entertainment 50%, donations to non-qualifying bodies 100%, corporate tax itself 100%…).
 *
 * The figures are a computation to support the return, not the return: losses carried forward, exempt income,
 * Qualifying Free Zone Person treatment and other reliefs are for the tax advisor to confirm.
 */
export const CORPORATE_TAX = {
  rate: 9,
  threshold: 375_000,
  /** Small Business Relief: revenue up to AED 3 million, for tax periods ending on or before 31 December 2026. */
  reliefRevenue: 3_000_000,
  reliefUntil: '2026-12-31'
} as const;

export interface CorporateTaxAdjustment {
  accountId: string;
  code: string;
  name: L;
  /** The expense booked in the period. */
  expense: number;
  /** The share of it that is not deductible (0–100). */
  disallowedPercent: number;
  /** Added back to the accounting profit. */
  disallowed: number;
}

export interface CorporateTaxComputation {
  from: string;
  to: string;
  revenue: number;
  /** Net profit of the period, as the profit and loss statement shows it. */
  accountingProfit: number;
  adjustments: CorporateTaxAdjustment[];
  totalDisallowed: number;
  /** Accounting profit plus the non-deductible expenses; a loss when negative. */
  taxableIncome: number;
  rate: number;
  threshold: number;
  /** The part of the taxable income taxed at 0%. */
  zeroRateBand: number;
  /** The part taxed at the rate. */
  taxableAtRate: number;
  corporateTax: number;
  /** Revenue is within the Small Business Relief limit and the period ends in time: the company may elect it. */
  reliefPossible: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

export function corporateTaxError(percent: number): string | null {
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? null : 'acct.err.ctPercent';
}

/** The corporate tax computation of a period from its profit and loss and the non-deductible share of each account. */
export function computeCorporateTax(
  pnl: ProfitAndLoss,
  disallowedPercent: (accountId: string) => number
): CorporateTaxComputation {
  const adjustments = [...pnl.costOfSales.rows, ...pnl.expenses.rows]
    .map((row) => {
      const percent = disallowedPercent(row.accountId);
      return {
        accountId: row.accountId,
        code: row.code,
        name: row.name,
        expense: row.amount,
        disallowedPercent: percent,
        disallowed: round2((row.amount * percent) / 100)
      };
    })
    .filter((a) => a.disallowedPercent > 0 && a.expense !== 0);
  const totalDisallowed = round2(adjustments.reduce((s, a) => s + a.disallowed, 0));
  const taxableIncome = round2(pnl.netProfit + totalDisallowed);
  const { rate, threshold } = CORPORATE_TAX;
  const zeroRateBand = round2(Math.min(Math.max(taxableIncome, 0), threshold));
  const taxableAtRate = round2(Math.max(taxableIncome - threshold, 0));
  return {
    from: pnl.from,
    to: pnl.to,
    revenue: pnl.revenue.total,
    accountingProfit: pnl.netProfit,
    adjustments,
    totalDisallowed,
    taxableIncome,
    rate,
    threshold,
    zeroRateBand,
    taxableAtRate,
    corporateTax: round2((taxableAtRate * rate) / 100),
    reliefPossible: pnl.revenue.total <= CORPORATE_TAX.reliefRevenue && pnl.to <= CORPORATE_TAX.reliefUntil
  };
}

/** Tax periods (financial years) starting in `startMonth` (1–12), newest first: the current one and `count - 1` before. */
export function taxPeriods(startMonth: number, today: string, count = 4): { id: string; from: string; to: string }[] {
  const [y, m] = today.split('-').map(Number);
  const firstYear = m >= startMonth ? y : y - 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  return Array.from({ length: count }, (_, i) => {
    const year = firstYear - i;
    const end = new Date(Date.UTC(year + 1, startMonth - 1, 0));
    const to = end.toISOString().slice(0, 10);
    return {
      id: startMonth === 1 ? String(year) : `${year}/${String(year + 1).slice(2)}`,
      from: `${year}-${pad(startMonth)}-01`,
      to
    };
  });
}
