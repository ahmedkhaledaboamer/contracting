import type {
  ComparisonColumn,
  ComparisonSection,
  CostCentreReport,
  CustomerStatement,
  PnlComparison
} from '../../types/accounting';
import { creditApplied } from '../../types/backoffice';
import { invoices, payments } from '../../data/finance';
import { issued } from '../../utils/finance';
import { postedLines, profitAndLoss } from './engine';
import { accounts } from '../../data/accounting';

const accountById = (id: string) => accounts.find((a) => a.id === id);

/*
 * ACC-01 management reports (the backend's ManagementReportService): the P&L comparison and the P&L by cost centre
 * from the posted ledger, and a customer's statement from the receivables the AR control account reconciles to.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => s.slice(0, 10);

/** The month to `to`, the year to `to`, and the same two a year earlier. */
export function comparisonPeriods(to: string): Record<ComparisonColumn, [string, string]> {
  const end = new Date(`${to}T00:00:00Z`);
  const back = new Date(end);
  back.setUTCFullYear(end.getUTCFullYear() - 1);
  const monthStart = (d: Date) => iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
  const yearStart = (d: Date) => `${d.getUTCFullYear()}-01-01`;
  return {
    month: [monthStart(end), iso(end)],
    monthPriorYear: [monthStart(back), iso(back)],
    ytd: [yearStart(end), iso(end)],
    ytdPriorYear: [yearStart(back), iso(back)]
  };
}

export function pnlComparison(to: string, projectId?: string): PnlComparison {
  const periods = comparisonPeriods(to);
  const cols = Object.keys(periods) as ComparisonColumn[];
  const pnl = Object.fromEntries(
    cols.map((c) => [c, profitAndLoss({ from: periods[c][0], to: periods[c][1], projectId })])
  ) as Record<ComparisonColumn, ReturnType<typeof profitAndLoss>>;
  const by = (pick: (r: (typeof pnl)['month']) => number) =>
    Object.fromEntries(cols.map((c) => [c, pick(pnl[c])])) as Record<ComparisonColumn, number>;
  const section = (key: 'revenue' | 'costOfSales' | 'expenses'): ComparisonSection => {
    const rows = new Map<string, ComparisonSection['rows'][number]>();
    cols.forEach((c) =>
      pnl[c][key].rows.forEach((r) => {
        const row = rows.get(r.accountId) ?? {
          accountId: r.accountId,
          code: r.code,
          name: r.name,
          month: 0,
          monthPriorYear: 0,
          ytd: 0,
          ytdPriorYear: 0
        };
        row[c] = r.amount;
        rows.set(r.accountId, row);
      })
    );
    return { rows: [...rows.values()].sort((a, b) => a.code.localeCompare(b.code)), total: by((r) => r[key].total) };
  };
  return {
    to: periods.month[1],
    periods,
    revenue: section('revenue'),
    costOfSales: section('costOfSales'),
    expenses: section('expenses'),
    grossProfit: by((r) => r.grossProfit),
    netProfit: by((r) => r.netProfit)
  };
}

export function costCentreReport(from: string, to: string): CostCentreReport {
  const rows = new Map<string, { key: string; revenue: number; costOfSales: number; expenses: number }>();
  postedLines({ from, to })
    .filter(({ entry }) => entry.source !== 'yearClose')
    .forEach(({ line }) => {
      const a = accountById(line.accountId);
      if (!a || (a.type !== 'revenue' && a.type !== 'expense')) return;
      const key = line.costCentre ?? 'unallocated';
      const row = rows.get(key) ?? { key, revenue: 0, costOfSales: 0, expenses: 0 };
      if (a.type === 'revenue') row.revenue += line.credit - line.debit;
      else row[a.statement === 'costOfSales' ? 'costOfSales' : 'expenses'] += line.debit - line.credit;
      rows.set(key, row);
    });
  const out = [...rows.values()]
    .map((r) => ({
      key: r.key,
      revenue: round2(r.revenue),
      costOfSales: round2(r.costOfSales),
      expenses: round2(r.expenses),
      net: round2(r.revenue - r.costOfSales - r.expenses)
    }))
    .sort((a, b) => Number(a.key === 'unallocated') - Number(b.key === 'unallocated') || a.key.localeCompare(b.key));
  return { from, to, rows: out, netProfit: round2(out.reduce((s, r) => s + r.net, 0)) };
}

type Event = Omit<CustomerStatement['lines'][number], 'balance'>;

/** Issued invoices, approved credit notes and write-offs, received payments and refunds; bounced payments are not on it. */
export function customerStatement(clientId: string, from: string, to: string): CustomerStatement {
  const events: Event[] = [];
  const mine = invoices.filter((i) => i.clientId === clientId && issued(i));
  mine.forEach((inv) => {
    events.push({ date: day(inv.issueDate), kind: 'invoice', code: inv.code, debit: inv.total, credit: 0 });
    (inv.creditNotes ?? [])
      .filter((cn) => cn.status === 'approved' || (cn.status === undefined && creditApplied(cn)))
      .forEach((cn) =>
        events.push({
          date: day(cn.decidedAt ?? cn.date),
          kind: 'creditNote',
          code: cn.code,
          ref: inv.code,
          debit: 0,
          credit: cn.total
        })
      );
    const wo = inv.writeOff;
    [...(wo?.earlier ?? []), ...(wo ? [wo] : [])]
      .filter((w) => w.status === 'approved')
      .forEach((w) =>
        events.push({
          date: day(w.decidedAt ?? w.requestedAt),
          kind: 'writeOff',
          code: inv.code,
          ref: inv.code,
          debit: 0,
          credit: w.amount
        })
      );
  });
  const ids = new Set(mine.map((i) => i.id));
  payments
    .filter(
      (p) =>
        p.direction === 'in' &&
        (p.status === 'verified' || p.status === 'refunded') &&
        (p.clientId === clientId || (p.invoiceId && ids.has(p.invoiceId)))
    )
    .forEach((p) => {
      events.push({
        date: day(p.verifiedAt ?? p.date),
        kind: 'payment',
        code: p.code,
        ref: mine.find((i) => i.id === p.invoiceId)?.code ?? p.reference,
        debit: 0,
        credit: p.amount
      });
      const refunds = p.refunds?.length
        ? p.refunds
        : p.status === 'refunded'
          ? [{ ...p.refund, amount: p.amount, voucherCode: undefined }]
          : [];
      refunds.forEach((r) =>
        events.push({
          date: day(r.decidedAt ?? r.requestedAt ?? p.date),
          kind: 'refund',
          code: r.voucherCode ?? p.code,
          ref: p.code,
          debit: r.amount ?? p.amount,
          credit: 0
        })
      );
    });
  const order = (e: Event) => `${e.date}|${e.kind === 'invoice' ? 0 : 1}|${e.code}`;
  events.sort((a, b) => order(a).localeCompare(order(b)));
  const opening = round2(events.filter((e) => e.date < from).reduce((s, e) => s + e.debit - e.credit, 0));
  let balance = opening;
  const lines = events
    .filter((e) => e.date >= from && e.date <= to)
    .map((e) => {
      balance = round2(balance + e.debit - e.credit);
      return { ...e, balance };
    });
  return {
    clientId,
    from,
    to,
    opening,
    lines,
    debits: round2(lines.reduce((s, l) => s + l.debit, 0)),
    credits: round2(lines.reduce((s, l) => s + l.credit, 0)),
    closing: balance
  };
}
