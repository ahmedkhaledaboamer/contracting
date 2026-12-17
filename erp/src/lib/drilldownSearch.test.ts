import { describe, expect, it } from 'vitest';
import { accounts, journalEntries } from '../data/accounting';
import { cashAccountIds, cashPosition } from '../features/accounting/engine';
import {
  accountsUnder,
  matchesJournalSearch,
  parseJournalSearch,
  matchesInvoiceSearch,
  matchesPipelineSearch,
  matchesProjectSearch,
  matchesTicketSearch,
  parseInvoicesSearch,
  parsePipelineSearch,
  parseProjectsSearch,
  parseServiceReportsSearch,
  parseShortageSearch,
  parseTicketsSearch
} from './drilldownSearch';

describe('drill-down search params', () => {
  it('keeps known filters and drops unknown keys and values', () => {
    expect(parseProjectsSearch({ status: 'delayed', client: 'cl-1', junk: 'x' })).toEqual({
      status: 'delayed',
      client: 'cl-1'
    });
    expect(parseProjectsSearch({ status: 'nope' })).toEqual({});
    expect(parseProjectsSearch({ health: 'delayed' })).toEqual({ status: 'delayed' });
    expect(parseInvoicesSearch({ status: 'overdue', client: '  ' })).toEqual({ status: 'overdue' });
    expect(parseTicketsSearch({ status: 'breached', priority: 'urgent' })).toEqual({ status: 'breached' });
    expect(parsePipelineSearch({ stage: 'won', owner: 'emp-4' })).toEqual({ stage: 'won', owner: 'emp-4' });
    expect(parseShortageSearch({ project: 'prj-1', status: 'late' })).toEqual({ project: 'prj-1', status: 'late' });
  });

  it('parses numbers the router has already decoded', () => {
    expect(parseServiceReportsSearch({ tab: 'repeats', window: 60, period: 'quarter' })).toEqual({
      tab: 'repeats',
      window: 60,
      period: 'quarter'
    });
    expect(parseServiceReportsSearch({ window: '0' })).toEqual({});
    expect(parseServiceReportsSearch({ window: 'abc' })).toEqual({});
  });

  it('applies the grouped statuses the dashboards count', () => {
    const p = (status: string, health: string) => ({ status, health, clientId: 'cl-1' });
    expect(matchesProjectSearch(p('execution', 'delayed'), { status: 'delayed' })).toBe(true);
    expect(matchesProjectSearch(p('completed', 'delayed'), { status: 'delayed' })).toBe(false);
    expect(matchesProjectSearch(p('planning', 'onTrack'), { status: 'open' })).toBe(true);
    expect(matchesProjectSearch(p('planning', 'onTrack'), { status: 'active' })).toBe(false);
    expect(matchesProjectSearch(p('planning', 'onTrack'), { client: 'cl-2' })).toBe(false);

    const inv = { status: 'partial', clientId: 'cl-1', total: 100, paid: 40 };
    expect(matchesInvoiceSearch(inv, { status: 'open' })).toBe(true);
    expect(matchesInvoiceSearch({ ...inv, paid: 100 }, { status: 'open' })).toBe(false);

    const now = '2026-11-16T10:00:00.000Z';
    const tk = { status: 'open', priority: 'high', slaDue: '2026-11-16T09:00:00.000Z' };
    expect(matchesTicketSearch(tk, { status: 'breached' }, now)).toBe(true);
    expect(matchesTicketSearch({ ...tk, firstResponseAt: now }, { status: 'breached' }, now)).toBe(false);
    expect(matchesTicketSearch(tk, { priority: 'low' }, now)).toBe(false);

    expect(matchesPipelineSearch({ stage: 'handover', ownerId: 'e' }, { stage: 'won' })).toBe(true);
  });
});

describe('journal drill-down (FIN-02)', () => {
  it('reads a books period, an account code and a source, and drops anything else', () => {
    expect(
      parseJournalSearch({ from: '2026-11-01', to: '2026-11-30', account: '1100', source: 'payment', x: 1 })
    ).toEqual({ from: '2026-11-01', to: '2026-11-30', account: '1100', source: 'payment' });
    expect(parseJournalSearch({ from: 'yesterday', to: '2026-13-45', source: 'nope' })).toEqual({});
  });

  it('takes in every account under a header', () => {
    const cash = accountsUnder(accounts, '1100');
    expect([...cash].map((id) => accounts.find((a) => a.id === id)?.code).sort()).toEqual([
      '1100',
      '1110',
      '1120',
      '1130'
    ]);
    expect(accountsUnder(accounts, '9999').size).toBe(0);
  });

  it('opens the very entries behind the dashboard cash figures', () => {
    const from = '2026-01-01';
    const to = new Date().toISOString().slice(0, 10);
    const cash = cashPosition(from, to);
    const ids = accountsUnder(accounts, '1100');
    const cashIds = cashAccountIds();
    let receipts = 0;
    let payments = 0;
    journalEntries
      .filter((e) => e.status === 'posted' && e.source !== 'opening')
      .filter((e) => matchesJournalSearch(e, { from, to, account: '1100' }, ids))
      .forEach((e) => {
        const lines = e.lines.filter((l) => cashIds.has(l.accountId));
        if (lines.length === e.lines.length) return; // between own cash accounts
        receipts += lines.reduce((s, l) => s + l.debit, 0);
        payments += lines.reduce((s, l) => s + l.credit, 0);
      });
    expect(Math.round(receipts * 100) / 100).toBe(cash.receipts);
    expect(Math.round(payments * 100) / 100).toBe(cash.payments);
    expect(cash.receipts + cash.payments).toBeGreaterThan(0);
  });
});
