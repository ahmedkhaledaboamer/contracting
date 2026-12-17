import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { aiMock, livePredictionData } from '../../mocks/aiMock';
import { journalEntries } from '../../data/accounting';
import { mayCall } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import { en } from '../../lib/locales/en';
import { ar } from '../../lib/locales/ar';
import type { RoleId } from '../../types/domain';
import type { Bill, Invoice } from '../../types/backoffice';
import type { GoodsReceipt, Project, PurchaseOrder, TechTask } from '../../types/operations';
import type { PredictionsResult } from './types';
import { DEFAULT_THRESHOLDS, levelAt } from './thresholds';
import {
  budgetOverrunSignal,
  cashFlowSignal,
  cashWindow,
  combine,
  deliveryHistory,
  methodFor,
  MIN_HISTORY,
  predict,
  projectDelaySignal,
  supplierLateness,
  type PredictionData
} from './predictions';

const NOW = new Date('2026-11-17T08:00:00.000Z');
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000).toISOString();

let template: Project;
beforeAll(() => {
  template = seedCaseStudy().project;
});

function data(over: Partial<PredictionData> = {}): PredictionData {
  return {
    now: NOW,
    projects: [],
    tasks: [],
    materialRequests: [],
    purchaseOrders: [],
    goodsReceipts: [],
    suppliers: [],
    inventory: [],
    costPostings: [],
    invoices: [],
    payments: [],
    bills: [],
    cashBalance: 0,
    monthlyPayroll: 0,
    unpaidPayrollRuns: 0,
    ...over
  };
}

/** A project in execution from 40 days ago to 40 days ahead, at the given approved progress. */
function project(progress: number, over: Partial<Project> = {}): Project {
  const p = structuredClone(template);
  return {
    ...p,
    id: 'p-test',
    code: 'PRJ-TEST',
    status: 'execution',
    startDate: day(-40),
    endDate: day(40),
    areas: [{ ...p.areas[0], percent: progress }],
    progressSubmissions: undefined as unknown as Project['progressSubmissions'],
    delayRecords: [],
    teamAssignment: undefined,
    ...over
  };
}

function task(id: string, over: Partial<TechTask> = {}): TechTask {
  return {
    id,
    code: id.toUpperCase(),
    title: { en: id, ar: id },
    projectId: 'p-test',
    system: 'masonry',
    assigneeId: 'emp-25',
    priority: 'medium',
    status: 'todo',
    due: day(10),
    plannedStart: day(5),
    plannedFinish: day(10),
    ...over
  };
}

/** Completed tasks for the history: `late` of them finished two days after plan. */
const doneTasks = (count: number, late: number) =>
  Array.from({ length: count }, (_, i) =>
    task(`h-${i}`, {
      projectId: 'p-old',
      status: 'done',
      plannedStart: day(-60),
      plannedFinish: day(-50),
      actualStart: day(-60),
      actualFinish: day(i < late ? -48 : -50)
    })
  );

function po(id: string, over: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id,
    code: id.toUpperCase(),
    rfqId: '',
    prId: '',
    mrId: '',
    projectId: 'p-other',
    supplierId: 'sup-a',
    status: 'approved',
    delivery: 'delivered',
    materialApproval: 'approved',
    lines: [
      {
        id: `${id}-l`,
        system: 'masonry',
        name: { en: 'Hollow block', ar: 'بلوك مفرغ' },
        brand: 'Dunestone',
        model: 'HCB',
        qty: 10,
        unitCost: 100,
        unitPrice: 100,
        received: 10
      }
    ],
    currency: 'AED',
    total: 1_000,
    paymentTerms: { en: '30 days', ar: '30 يوماً' },
    createdAt: day(-90),
    eta: day(-60),
    ...over
  };
}
const receipt = (poId: string, date: string): GoodsReceipt => ({
  id: `gr-${poId}`,
  code: `GR-${poId}`,
  poId,
  mrId: '',
  projectId: 'p-other',
  warehouseId: 'wh-dubai',
  lines: [],
  by: 'emp-14',
  date
});
const supplier = {
  id: 'sup-a',
  code: 'SUP-A',
  name: { en: 'Supplier A', ar: 'المورد أ' },
  categories: ['masonry' as const],
  rating: 4,
  leadDays: 10,
  paymentTerms: { en: '30 days', ar: '30 يوماً' },
  warrantyMonths: 12,
  contact: { en: 'A', ar: 'أ' },
  phone: '',
  email: '',
  country: 'AE' as const,
  status: 'active' as const
};

/** Six delivered orders from SUP-A, three of them received four days after the promised date. */
function supplierHistory() {
  const orders = Array.from({ length: 6 }, (_, i) => po(`po-h${i}`));
  const receipts = orders.map((o, i) => receipt(o.id, i < 3 ? day(-56) : day(-61)));
  return { orders, receipts };
}

const keys = (messages: { key: string }[]) => messages.map((m) => m.key);
const lookup = (dict: object, key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);

describe('method and confidence by history size', () => {
  it('is rule-based with low confidence below the threshold and statistical from it', () => {
    expect(methodFor(MIN_HISTORY.tasks - 1, MIN_HISTORY.tasks)).toEqual({ method: 'ruleBased', confidence: 'low' });
    expect(methodFor(MIN_HISTORY.tasks, MIN_HISTORY.tasks)).toEqual({ method: 'statistical', confidence: 'medium' });
    expect(methodFor(MIN_HISTORY.tasks * 3, MIN_HISTORY.tasks)).toEqual({ method: 'statistical', confidence: 'high' });
  });

  it('rounds rule-based estimates to 10% and keeps every probability below certainty', () => {
    expect(combine(0.1, [0.37], 'ruleBased')).toBe(0.4);
    expect(combine(0.1, [0.37], 'statistical')).toBe(0.43);
    expect(combine(0.5, [0.9, 0.9, 0.9], 'statistical')).toBeLessThanOrEqual(0.95);
  });

  it('labels a low-history delay signal as a rule-based estimate with low confidence', () => {
    const p = project(50, {});
    const tasks = [task('t-late', { plannedFinish: day(-5), due: day(-5), status: 'inProgress' }), ...doneTasks(3, 1)];
    const signal = projectDelaySignal(data({ projects: [p], tasks }), p)!;
    expect(signal.method).toBe('ruleBased');
    expect(signal.confidence).toBe('low');
    expect(signal.history).toEqual({ count: 3, required: MIN_HISTORY.tasks });
    expect(Math.round(signal.probability * 10) / 10).toBe(signal.probability);
    expect(keys(signal.limits)).toContain('ai.predict.limits.ruleBased');
    expect(keys(signal.reasons)).toContain('ai.predict.reason.overdueTasks');
    expect(keys(signal.reasons)).not.toContain('ai.predict.reason.taskBaseRate');
  });

  it('switches to the statistical method once enough completed tasks exist, citing the base rate', () => {
    const p = project(50);
    const open = task('t-late', { plannedFinish: day(-5), due: day(-5), status: 'inProgress' });
    const signal = projectDelaySignal(data({ projects: [p], tasks: [open, ...doneTasks(20, 10)] }), p)!;
    expect(signal.method).toBe('statistical');
    expect(signal.confidence).toBe('medium');
    const base = signal.reasons.find((r) => r.key === 'ai.predict.reason.taskBaseRate');
    expect(base?.params).toMatchObject({ late: 10, count: 20, share: 50 });
    // The 50% base rate plus an overdue task: more likely than either alone.
    expect(signal.probability).toBeGreaterThan(0.5);
  });
});

describe('AI-06 thresholds in effect', () => {
  it('an approved change of the history minimum and the levels changes the estimate', () => {
    const p = project(50);
    const open = task('t-late', { plannedFinish: day(-5), due: day(-5), status: 'inProgress' });
    const tasks = [open, ...doneTasks(10, 5)];
    expect(projectDelaySignal(data({ projects: [p], tasks }), p)!.method).toBe('ruleBased');
    const thresholds = { ...DEFAULT_THRESHOLDS, minHistory: { ...DEFAULT_THRESHOLDS.minHistory, tasks: 10 } };
    const signal = projectDelaySignal(data({ projects: [p], tasks, thresholds }), p)!;
    expect(signal.method).toBe('statistical');
    expect(signal.history).toEqual({ count: 10, required: 10 });

    // Shown from, and graded at, the thresholds in effect.
    const all = predict(data({ projects: [p], tasks, thresholds }), ['projectDelay']).signals;
    expect(all).toHaveLength(1);
    expect(all[0].level).toBe(levelAt(all[0].probability, thresholds));
    const strict = { ...thresholds, showFrom: 0.95, medium: 0.95, high: 0.95 };
    expect(predict(data({ projects: [p], tasks, thresholds: strict }), ['projectDelay']).signals).toEqual([]);
  });
});

describe('supplier lateness', () => {
  it('is the share of delivered orders received after their promised date', () => {
    const { orders, receipts } = supplierHistory();
    const history = deliveryHistory({ purchaseOrders: orders, goodsReceipts: receipts });
    const record = supplierLateness(history, 'sup-a');
    expect(record).toMatchObject({ delivered: 6, late: 3, lateShare: 0.5, averageDaysLate: 4 });
  });

  it('warns the PM about a likely installation delay from an order due after the task and a late supplier', () => {
    const { orders, receipts } = supplierHistory();
    const open = po('po-open', {
      projectId: 'p-test',
      delivery: 'ordered',
      eta: day(12),
      lines: [{ ...orders[0].lines[0], received: 0, qty: 3 }]
    });
    const install = task('t-install', { plannedFinish: day(8), due: day(8), purchaseOrderId: 'po-open' });
    const p = project(40);
    const signal = projectDelaySignal(
      data({
        projects: [p],
        tasks: [install],
        purchaseOrders: [...orders, open],
        goodsReceipts: receipts,
        suppliers: [supplier]
      }),
      p
    )!;
    const after = signal.reasons.find((r) => r.key === 'ai.predict.reason.poAfterTask');
    expect(after?.params).toMatchObject({ po: 'PO-OPEN', qty: 3, task: 'T-INSTALL', days: 4 });
    const late = signal.reasons.find((r) => r.key === 'ai.predict.reason.supplierLateShare');
    expect(late?.params).toMatchObject({ supplier: 'SUP-A', late: 3, count: 6, share: 50 });
    expect(signal.sources.map((s) => s.id)).toEqual(expect.arrayContaining(['PO-OPEN', 'T-INSTALL', 'SUP-A']));
  });
});

describe('budget overrun', () => {
  it('counts approved orders not yet delivered as committed cost against the current budget', () => {
    const p = project(30, {
      budgetBaseline: { ...template.budgetBaseline!, total: 100_000 },
      budgetAdjustments: [],
      budget: {
        ...template.budget,
        material: 60_000,
        labor: 0,
        subcontract: 0,
        other: 0,
        laborActual: 0,
        subcontractActual: 0,
        otherActual: 0
      }
    });
    const posting = {
      id: 'c1',
      code: 'C1',
      projectId: 'p-test',
      account: 'materialCost' as const,
      sourceType: 'allocation' as const,
      sourceCode: 'AL-1',
      amount: 60_000,
      currency: 'AED' as const,
      date: day(-10),
      status: 'posted' as const
    };
    const committed = po('po-c', {
      projectId: 'p-test',
      delivery: 'ordered',
      lines: [{ ...po('x').lines[0], qty: 450, received: 0, unitPrice: 100 }]
    });
    const withPo = budgetOverrunSignal(
      data({ projects: [p], costPostings: [posting], purchaseOrders: [committed] }),
      p
    )!;
    const exposure = withPo.reasons.find((r) => r.key === 'ai.predict.reason.exposure');
    expect(exposure?.params).toMatchObject({ committed: { money: 45_000 }, budget: { money: 100_000 }, share: 105 });
    expect(withPo.method).toBe('ruleBased');
    expect(withPo.probability).toBeGreaterThanOrEqual(0.6);
    expect(withPo.sources.map((s) => s.id)).toContain('PO-C');

    // Without the order the same project is within budget: no signal.
    expect(budgetOverrunSignal(data({ projects: [p], costPostings: [posting] }), p)).toBeUndefined();
  });
});

describe('cash-flow pressure', () => {
  const bill = (id: string, amount: number, due: number): Bill => ({
    id,
    code: id.toUpperCase(),
    poId: '',
    poCode: '',
    supplierId: 'sup-a',
    projectId: 'p-test',
    currency: 'AED',
    amount,
    paid: 0,
    issueDate: day(-10),
    dueDate: day(due),
    status: 'open'
  });
  const invoice = (id: string, total: number, due: number, status: Invoice['status'] = 'sent'): Invoice => ({
    id,
    code: id.toUpperCase(),
    clientId: 'c1',
    kind: 'progress',
    label: { en: id, ar: id },
    currency: 'AED',
    net: total,
    vatRate: 0,
    vat: 0,
    total,
    paid: 0,
    status,
    issueDate: day(-20),
    dueDate: day(due)
  });

  it('counts a bill in the 60-day window but not in the 30-day one', () => {
    const d = data({ cashBalance: 100_000, bills: [bill('b-45', 80_000, 45)] });
    expect(cashWindow(d, 30).payables).toBe(0);
    expect(cashWindow(d, 60).payables).toBe(80_000);
  });

  it('signals pressure when cash plus expected collections do not cover what falls due', () => {
    const d = data({
      cashBalance: 50_000,
      bills: [bill('b-10', 60_000, 10), bill('b-45', 80_000, 45)],
      invoices: [invoice('i-20', 40_000, 20), invoice('i-old', 20_000, -100, 'overdue')],
      monthlyPayroll: 30_000
    });
    const w30 = cashWindow(d, 30);
    // Rule-based collection: 85% of the invoice not yet due, 20% of the one 100 days overdue.
    expect(w30.expectedIn).toBeCloseTo(40_000 * 0.85 + 20_000 * 0.2);
    expect(w30.out).toBe(60_000 + 30_000);
    const signal = cashFlowSignal(d)!;
    expect(signal.method).toBe('ruleBased');
    expect(signal.confidence).toBe('low');
    expect(signal.level).toBe('high');
    expect(keys(signal.reasons)).toEqual(
      expect.arrayContaining(['ai.predict.reason.cashCoverage', 'ai.predict.reason.cashWindow'])
    );
    expect(keys(signal.limits)).toContain('ai.predict.limits.readOnly');
  });

  it('stays silent when the balance covers both windows', () => {
    expect(cashFlowSignal(data({ cashBalance: 1_000_000, bills: [bill('b', 10_000, 10)] }))).toBeUndefined();
  });
});

describe('predictions endpoint (seeded data)', () => {
  const call = (role: RoleId) =>
    aiMock.predictions(undefined, { actorId: roles.find((r) => r.id === role)!.userId }) as PredictionsResult;

  it('filters the signals by role', () => {
    expect(new Set(call('ceo').signals.map((s) => s.kind)).size).toBeGreaterThan(1);
    expect(call('projectManager').kinds).toEqual(['projectDelay', 'budgetOverrun']);
    expect(call('projectManager').signals.every((s) => s.kind === 'projectDelay' || s.kind === 'budgetOverrun')).toBe(
      true
    );
    expect(call('procurementOfficer').signals.every((s) => s.kind === 'stockShortage')).toBe(true);
    expect(call('accountant').kinds).toEqual(['cashFlowPressure']);
    expect(() => call('salesEngineer')).toThrow();
    expect(mayCall('projectManager', 'ai', 'predictions', true)).toBe(true);
    expect(mayCall('technician', 'ai', 'predictions', true)).toBe(false);
  });

  it('does not flag the completed PRJ-2026-001, still flags active projects, and changes no journal entry', () => {
    livePredictionData();
    const before = JSON.stringify(journalEntries);
    const result = call('ceo');
    expect(JSON.stringify(journalEntries)).toBe(before);
    // Completed and handed over: its 3-day delay and its fully booked costs are history, not a risk.
    expect(result.signals.filter((s) => s.subject.id === 'PRJ-2026-001')).toEqual([]);
    const projectRisks = result.signals.filter((s) => s.kind === 'projectDelay' || s.kind === 'budgetOverrun');
    expect(projectRisks.length).toBeGreaterThan(0);
    // The late PO-018 delivery still counts in SUP-06's delivery history.
    const history = deliveryHistory(livePredictionData());
    expect(supplierLateness(history, seedCaseStudy().supplier.id)).toMatchObject({ delivered: 1, late: 1 });
  });

  it('only shows signals worth attention, most likely first, with translated reasons', () => {
    const { signals } = predict(livePredictionData(), ['projectDelay', 'budgetOverrun', 'stockShortage']);
    expect(signals.every((s) => s.probability >= 0.3 && s.reasons.length > 0 && s.limits.length > 0)).toBe(true);
    expect(signals.map((s) => s.probability)).toEqual([...signals.map((s) => s.probability)].sort((a, b) => b - a));
    for (const s of signals) {
      for (const m of [...s.reasons, ...s.limits]) {
        expect(typeof lookup(en, m.key), m.key).toBe('string');
        expect(typeof lookup(ar, m.key), m.key).toBe('string');
      }
    }
  });
});
