import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { financeMock } from '../../mocks/backofficeMock';
import { projectsMock } from '../../mocks/operationsMock';
import { journalEntries } from '../../data/accounting';
import { bills, invoices, payments, pettyCash } from '../../data/finance';
import { costPostings, stockMovements } from '../../data/procurement';
import { inventory } from '../../data/inventory';
import { projects } from '../../data/projects';
import { laborCosts } from '../../data/costing';
import { sensitiveAuditLog } from '../security/audit';
import type { Invoice, VatTreatment } from '../../types/backoffice';
import {
  createBill,
  createInvoice,
  decideInvoice,
  decidePayment,
  requestBillPayment,
  unbilledTerms
} from '../backoffice/engine';
import {
  accountByKey,
  balanceSheet,
  cashAccountIds,
  cashFlow,
  projectProfitability,
  syncLedger,
  today,
  vatReturn
} from '../accounting/engine';
import { createVariation, reviewVariation, reviseEstimate } from '../operations/engine';
import { projectProfitabilityView, type ProjectProfitabilityView } from '../projects/costing';
import { changeHistory, historyForProject } from '../projects/history';
import { budgetFigures, financials } from '../../utils/projects';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const PM = 'emp-12';

let cs: ReturnType<typeof seedCaseStudy>;
/** A live project other than the case study, so its figures stay exact. */
const live = () =>
  projects.find((p) => p.status === 'execution' && p.code !== 'PRJ-2026-001' && p.paymentTerms.length > 1)!;

beforeAll(() => {
  cs = seedCaseStudy();
  syncLedger();
});

const entryFor = (key: string) => {
  syncLedger();
  return journalEntries.find((e) => e.sourceKey === key);
};
const lineOn = (entry: NonNullable<ReturnType<typeof entryFor>>, key: Parameters<typeof accountByKey>[0]) =>
  entry.lines.find((l) => l.accountId === accountByKey(key).id);

/** The next installment not billed yet, on a project other than the case study. */
function openTerm() {
  const project = projects.find((p) => p.code !== 'PRJ-2026-001' && unbilledTerms(p).length > 0)!;
  return { projectId: project.id, termIndex: unbilledTerms(project)[0] };
}

/** A new invoice on a project with the given treatment, approved so it posts. */
function invoiceWith(treatment: VatTreatment): Invoice {
  const inv = createInvoice({ ...openTerm(), vatTreatment: treatment });
  decideInvoice(inv.id, true);
  return inv;
}

describe('VAT treatment per transaction', () => {
  it('defaults to standard 5% and posts output VAT', () => {
    const inv = createInvoice(openTerm());
    expect(inv).toMatchObject({ vatTreatment: 'standard', vatRate: 5 });
    // 5% of the installment, within the rounding that keeps the installments adding up to the contract.
    expect(Math.abs(inv.vat - inv.net * 0.05)).toBeLessThanOrEqual(1);
    decideInvoice(inv.id, true);
    const entry = entryFor(`invoice:${inv.id}`)!;
    expect(lineOn(entry, 'vatOutput')).toMatchObject({ credit: inv.vat, taxBase: inv.net });
  });

  it('posts no VAT on zero-rated, exempt and out-of-scope invoices and reports each on its own line', () => {
    const before = vatReturn('2000-01-01', today());
    const zero = invoiceWith('zeroRated');
    const exempt = invoiceWith('exempt');
    const outside = invoiceWith('outOfScope');
    [zero, exempt, outside].forEach((inv) => {
      expect(inv.vat).toBe(0);
      expect(inv.vatRate).toBe(0);
      expect(inv.total).toBe(inv.net);
      const entry = entryFor(`invoice:${inv.id}`)!;
      expect(lineOn(entry, 'vatOutput')).toBeUndefined();
      expect(entry.lines.some((l) => l.vatSide === 'output' && l.vatTreatment === inv.vatTreatment)).toBe(true);
    });
    expect(journalEntries.some((e) => e.lines.some((l) => l.accountId === 'acc-2290'))).toBe(false);
    const after = vatReturn('2000-01-01', today());
    expect(after.zeroRatedSales - before.zeroRatedSales).toBeCloseTo(zero.net, 2);
    expect(after.exemptSales - before.exemptSales).toBeCloseTo(exempt.net, 2);
    expect(after.outOfScopeSales - before.outOfScopeSales).toBeCloseTo(outside.net, 2);
    // Zero-rated and exempt supplies are part of total sales; out-of-scope is a memo line only.
    expect(after.totalSales - before.totalSales).toBeCloseTo(zero.net + exempt.net, 2);
    expect(after.outputVat).toBe(before.outputVat);
    expect(after.taxableSales).toBe(before.taxableSales);
    expect(after.netPayable).toBe(Math.round((after.outputVat - after.inputVat) * 100) / 100);
  });

  it('recovers input VAT only on standard-rated bills', () => {
    const before = vatReturn('2000-01-01', today());
    const project = live();
    const input = { supplierId: 'sup-1', projectId: project.id, issueDate: today(), dueDays: 30 };
    const standard = createBill({ ...input, reference: 'SINV-STD', amount: 1_050, vatTreatment: 'standard' });
    const exempt = createBill({ ...input, reference: 'SINV-EX', amount: 400, vatTreatment: 'exempt' });
    const std = entryFor(`bill:${standard.id}`)!;
    expect(lineOn(std, 'vatInput')).toMatchObject({ debit: 50, taxBase: 1_000 });
    expect(lineOn(std, 'payables')?.credit).toBe(1_050);
    const ex = entryFor(`bill:${exempt.id}`)!;
    expect(lineOn(ex, 'vatInput')).toBeUndefined();
    expect(lineOn(ex, 'projectSiteExpenses')?.debit).toBe(400);
    const after = vatReturn('2000-01-01', today());
    expect(after.inputVat - before.inputVat).toBeCloseTo(50, 2);
    expect(after.taxablePurchases - before.taxablePurchases).toBeCloseTo(1_000, 2);
    expect(after.nonVatPurchases - before.nonVatPurchases).toBeCloseTo(400, 2);
  });

  it('seeds zero-rated, exempt and out-of-scope examples', () => {
    const kinds = new Set(invoices.map((i) => i.vatTreatment ?? 'standard'));
    expect([...kinds]).toEqual(expect.arrayContaining(['standard', 'zeroRated', 'exempt', 'outOfScope']));
    expect(bills.some((b) => b.vatTreatment === 'exempt')).toBe(true);
    expect(bills.some((b) => b.vatTreatment === 'outOfScope')).toBe(true);
  });

  it('creates a bill through the finance API', () => {
    expect(() =>
      financeMock.createBill(
        {
          supplierId: 'sup-1',
          projectId: '',
          reference: 'SINV-GEN',
          amount: 210,
          issueDate: today(),
          dueDays: 30,
          vatTreatment: 'standard'
        },
        { actorId: ACCOUNTANT }
      )
    ).not.toThrow();
  });
});

describe('cash flow statement', () => {
  const ranges: [string, string][] = [
    ['2025-01-01', today()],
    [`${today().slice(0, 4)}-01-01`, today()],
    [`${today().slice(0, 7)}-01`, today()]
  ];

  it.each(ranges)('closes on the cash and bank balances of the balance sheet (%s – %s)', (from, to) => {
    syncLedger();
    const statement = cashFlow(from, to);
    const cash = cashAccountIds();
    const onBalanceSheet = balanceSheet(to)
      .assets.rows.filter((r) => cash.has(r.accountId))
      .reduce((s, r) => s + r.amount, 0);
    expect(statement.closingCash).toBeCloseTo(onBalanceSheet, 2);
    expect(statement.difference).toBe(0);
    expect(statement.openingCash + statement.netChange).toBeCloseTo(statement.closingCash, 2);
    expect(statement.operating).toBeCloseTo(
      statement.netProfit +
        statement.adjustments.reduce((s, r) => s + r.amount, 0) +
        statement.workingCapital.reduce((s, r) => s + r.amount, 0),
      2
    );
  });

  it('starts from the opening balances on the first day of the books', () => {
    const statement = cashFlow('2025-01-01', today());
    expect(statement.openingCash).toBe(2_500_000 + 30_000 + 15_000);
    expect(statement.financing.every((r) => !r.key.includes('3100'))).toBe(true);
    expect(statement.adjustments[0].key).toBe('depreciation');
  });
});

describe('case-study project profitability', () => {
  const view = () => {
    const project = projects.find((p) => p.code === 'PRJ-2026-001')!;
    return projectProfitabilityView(project, {
      costPostings,
      stockMovements,
      inventory,
      laborCosts,
      pettyCash,
      bills
    });
  };

  it('traces every cost line to its record and sums to the BOQ figures', () => {
    const v = view();
    const by = (key: string) => v.categories.find((c) => c.key === key)!;
    expect(by('materials').actual).toBe(11_200);
    expect(by('labor').actual).toBe(4_500);
    expect(by('other').actual).toBe(800);
    expect(v.totalCost).toBe(16_500);
    expect(v.contractValue).toBe(25_000);
    expect(v.grossProfit).toBe(8_500);
    expect(v.margin).toBe(34);
    expect(v.baseline).toBe(16_500);
    expect(v.varianceVsBaseline).toBe(0);
    v.categories.forEach((c) => {
      expect(c.lines.length).toBeGreaterThan(0);
      expect(c.lines.every((l) => l.sourceType !== 'unitemised' && l.code && l.href)).toBe(true);
      expect(c.lines.reduce((s, l) => s + l.amount, 0)).toBe(c.actual);
    });
    // Stock issues (ISS-010 for the 5 water heaters on MR-005, and MR-004) and the PO-018 allocation.
    expect(by('materials').lines.every((l) => /^(AL|ISS)-/.test(l.code))).toBe(true);
    expect(by('materials').lines.map((l) => l.code)).toContain('ISS-010');
    expect(by('labor').lines.every((l) => /^LAB-/.test(l.code) && l.hours! * l.rate! === l.amount)).toBe(true);
    expect(by('other').lines.every((l) => l.sourceType === 'pettyCash')).toBe(true);
    expect(v.recognizedRevenue).toBeGreaterThan(0);
  });

  it('matches the ledger: cost of sales on the project is 16,500', () => {
    syncLedger();
    expect(projectProfitability(cs.project.id).actualCost).toBe(16_500);
    expect(projectProfitability(cs.project.id).estimatedCost).toBe(16_500);
    expect(Math.round(financials(cs.project, costPostings).margin)).toBe(34);
  });

  it('is served by the projects API', () => {
    const served = projectsMock.profitability(
      { id: cs.project.id },
      { actorId: ACCOUNTANT }
    ) as ProjectProfitabilityView;
    expect(served.totalCost).toBe(16_500);
  });
});

describe('budget baseline and version history', () => {
  it('freezes the baseline at registration and records it', () => {
    expect(cs.project.budgetBaseline).toMatchObject({ total: 16_500, material: 11_200, labor: 4_500, other: 800 });
    const set = historyForProject(cs.project.id).find((h) => h.subject === 'budget' && h.field === 'baseline');
    expect(set).toMatchObject({ to: 16_500, kind: 'change' });
  });

  it('keeps the baseline when a variation is approved: current = baseline + approved', () => {
    const p = cs.project;
    const value = p.value;
    const variation = createVariation(
      { projectId: p.id, description: 'Two extra water heaters', costImpact: 1_200, timeImpactDays: 2 },
      PM
    );
    expect(budgetFigures(p).current).toBe(16_500);
    reviewVariation(p.id, variation.id, 'gm', true, GM, 'Approved');
    expect(variation.status).toBe('approved');
    expect(p.budgetBaseline?.total).toBe(16_500);
    expect(p.budget.other).toBe(800);
    expect(budgetFigures(p)).toEqual({ baseline: 16_500, approvedChanges: 1_200, current: 17_700 });
    expect(financials(p, costPostings).budget).toBe(17_700);
    expect(p.value).toBe(value + 1_200);
    const history = historyForProject(p.id);
    expect(history.find((h) => h.subject === 'variation' && h.recordId === variation.id)).toMatchObject({
      kind: 'approved',
      actorId: GM,
      field: 'gm'
    });
    expect(history.find((h) => h.subject === 'budget' && h.field === 'current')).toMatchObject({
      from: 16_500,
      to: 17_700,
      actorId: GM
    });
    const v = projectsMock.profitability({ id: p.id }, { actorId: ACCOUNTANT }) as ProjectProfitabilityView;
    expect(v).toMatchObject({ baseline: 16_500, approvedChanges: 1_200, currentBudget: 17_700 });
    expect(v.varianceVsCurrent).toBe(1_200);
    // Restore the contract value so the other case-study checks keep their figures.
    p.value = value;
  });

  it('records a rejected variation with the actor and reason', () => {
    const p = cs.project;
    const variation = createVariation(
      { projectId: p.id, description: 'Extra socket outlet', costImpact: 500, timeImpactDays: 0 },
      PM
    );
    reviewVariation(p.id, variation.id, 'gm', false, GM, 'Out of scope');
    expect(changeHistory[0]).toMatchObject({ kind: 'rejected', reason: 'Out of scope', recordCode: variation.code });
    expect(budgetFigures(p).approvedChanges).toBe(1_200);
  });

  it('keeps every changed estimate figure with the reason, and writes the audit log', () => {
    const p = cs.project;
    const audit = sensitiveAuditLog.length;
    reviseEstimate(
      p.id,
      { material: 11_200, labor: 5_000, subcontract: 0, other: 800, reason: 'Extra night shift' },
      PM
    );
    expect(changeHistory[0]).toMatchObject({
      subject: 'estimate',
      field: 'labor',
      from: 4_500,
      to: 5_000,
      reason: 'Extra night shift',
      actorId: PM
    });
    expect(p.budgetBaseline?.total).toBe(16_500);
    expect(sensitiveAuditLog.length).toBe(audit + 1);
    expect(() => reviseEstimate(p.id, { material: 1, labor: 1, subcontract: 0, other: 0, reason: ' ' }, PM)).toThrow(
      'projects.budget.reasonRequired'
    );
    reviseEstimate(p.id, { material: 11_200, labor: 4_500, subcontract: 0, other: 800, reason: 'Back to BOQ' }, PM);
  });

  it('records the GM decision on an outgoing payment', () => {
    const bill = bills.find((b) => b.paid < b.amount && b.projectId)!;
    const pay = requestBillPayment(bill.id, 10, 'bank', 'SWIFT-H1', ACCOUNTANT);
    decidePayment(pay.id, false, GM);
    expect(changeHistory[0]).toMatchObject({ subject: 'payment', kind: 'rejected', actorId: GM, recordId: pay.id });
    expect(payments.find((p) => p.id === pay.id)?.status).toBe('rejected');
  });
});
