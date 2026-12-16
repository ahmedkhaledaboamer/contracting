import { openValueByProject } from '../procurement/lineAllocation';
import type { L } from '../../types/domain';
import type { Bill, PettyCash } from '../../types/backoffice';
import type {
  CostPosting,
  InventoryItem,
  LaborCostEntry,
  Project,
  PurchaseOrder,
  StockMovement
} from '../../types/operations';
import { forecastByCode, type CostCodeFigures, type CostTotals } from '../../utils/costForecast';
import { budgetFigures, projectProgress, recognizedRevenue } from '../../utils/projects';

type CostCategory = 'materials' | 'labor' | 'other';

type CostSourceType =
  | 'allocation'
  | 'return'
  | 'directToSite'
  | 'variation'
  | 'costCentre'
  | 'stockIssue'
  | 'labor'
  | 'pettyCash'
  | 'bill'
  | 'unitemised';

/** One cost on a project, with the record it came from so the screen can link to it. */
export interface CostLine {
  id: string;
  category: CostCategory;
  sourceType: CostSourceType;
  /** Code of the source record: allocation, stock issue, labour record, petty-cash voucher or bill. */
  code: string;
  date?: string;
  description?: L;
  employeeId?: string;
  /** Labour: the hours and the hourly rate. */
  hours?: number;
  rate?: number;
  /** The task, visit or PO the cost was booked against. */
  reference?: string;
  amount: number;
  /** Screen of the source record. */
  href?: string;
}

export interface CostCategoryView {
  key: CostCategory;
  /** From the frozen baseline. */
  budget: number;
  actual: number;
  lines: CostLine[];
}

export interface ProjectProfitabilityView {
  projectId: string;
  code: string;
  contractValue: number;
  recognizedRevenue: number;
  approvedProgress: number;
  categories: CostCategoryView[];
  totalCost: number;
  /** Contract value minus cost to date. */
  grossProfit: number;
  /** Gross profit as a percent of contract value. */
  margin: number;
  baseline: number;
  approvedChanges: number;
  currentBudget: number;
  /** Budget minus cost: positive is under budget. */
  varianceVsBaseline: number;
  varianceVsCurrent: number;
  /** FIN-05: estimated, committed, actual and forecast-at-completion cost per cost code, and their totals. */
  costCodes: CostCodeFigures[];
  forecast: CostTotals;
}

export interface CostSources {
  costPostings: CostPosting[];
  stockMovements: StockMovement[];
  inventory: InventoryItem[];
  laborCosts: LaborCostEntry[];
  pettyCash: PettyCash[];
  bills: Bill[];
  /** For committed cost: approved purchase orders not yet delivered. */
  purchaseOrders?: PurchaseOrder[];
}

/**
 * Remaining value of a project's approved, undelivered purchase orders (the committed cost on materials). PRC-01: a
 * line split across projects commits each project to its own share.
 */
export function committedOnOrders(orders: PurchaseOrder[], projectId: string): number {
  return orders
    .filter((po) => po.status === 'approved' && po.delivery !== 'delivered')
    .reduce((s, po) => s + (openValueByProject(po.lines, po.projectId)[projectId] ?? 0), 0);
}

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

const postingHref: Record<CostPosting['sourceType'], string> = {
  allocation: '/store/allocations',
  return: '/store/allocations',
  directToSite: '/procurement/orders',
  variation: '/projects',
  costCentre: '/store/stock-in'
};

const laborHref: Record<LaborCostEntry['source'], string> = {
  task: '/technical/tasks',
  siteVisit: '/technical/field',
  timesheet: '/projects/labour'
};

/** Older records hold a cost total without itemised records: the remainder is shown as one line. */
function remainder(category: CostCategory, recorded: number, lines: CostLine[], projectId: string): CostLine[] {
  const gap = round2(recorded - lines.reduce((s, l) => s + l.amount, 0));
  return gap > 0.5
    ? [{ id: `${projectId}-${category}-rest`, category, sourceType: 'unitemised', code: '—', amount: gap }]
    : [];
}

/**
 * Project profitability with every cost traceable: materials to the allocation, return or stock issue; direct labour
 * to the labour cost records; other costs to approved petty cash and supplier bills charged to the project.
 */
export function projectProfitabilityView(p: Project, src: CostSources): ProjectProfitabilityView {
  const materials: CostLine[] = [
    ...src.costPostings
      .filter((c) => c.projectId === p.id)
      .map((c): CostLine => ({
        id: c.id,
        category: 'materials',
        sourceType: c.sourceType,
        code: c.sourceCode,
        date: c.date,
        reference: c.code,
        amount: round2(c.amount),
        href: postingHref[c.sourceType]
      })),
    ...src.stockMovements
      .filter((m) => m.kind === 'out' && m.projectId === p.id)
      .flatMap((m): CostLine[] => {
        const item = src.inventory.find((i) => i.id === m.itemId);
        return item
          ? [
              {
                id: m.id,
                category: 'materials',
                sourceType: 'stockIssue',
                code: m.code,
                date: m.date,
                description: item.name,
                // B6: at the movement's own cost (older movements without one: the current cost).
                amount: round2(m.qty * (m.unitCost ?? item.unitCost)),
                href: '/store/stock-out'
              }
            ]
          : [];
      })
  ];

  const laborLines: CostLine[] = src.laborCosts
    .filter((l) => l.projectId === p.id && (!l.status || l.status === 'posted'))
    .map((l) => ({
      id: l.id,
      category: 'labor',
      sourceType: 'labor',
      code: l.code,
      date: l.date,
      description: l.note,
      employeeId: l.employeeId,
      hours: l.hours,
      rate: l.rate,
      reference: l.sourceCode,
      amount: round2(l.amount),
      href: laborHref[l.source]
    }));
  const labor = [...laborLines, ...remainder('labor', p.budget.laborActual, laborLines, p.id)];

  const petty: CostLine[] = src.pettyCash
    .filter((r) => r.projectId === p.id && r.status === 'approved')
    .map((r) => ({
      id: r.id,
      category: 'other',
      sourceType: 'pettyCash',
      code: r.code,
      date: r.date,
      description: r.description,
      employeeId: r.employeeId,
      amount: round2(r.amount),
      href: '/finance/petty-cash'
    }));
  // Supplier bills entered by Accounts against the project (not purchase orders, which are materials): net of VAT.
  const billLines: CostLine[] = src.bills
    .filter((b) => !b.poId && !b.fixedAssetId && b.projectId === p.id)
    .map((b) => {
      const vat = (b.vatTreatment ?? 'standard') === 'standard' ? (b.amount * 5) / 105 : 0;
      return {
        id: b.id,
        category: 'other',
        sourceType: 'bill',
        code: b.code,
        date: b.issueDate,
        reference: b.poCode,
        amount: round2(b.amount - vat),
        href: '/finance/payables'
      };
    });
  // Approved petty cash is already counted in otherActual; any older remainder stays one line.
  const other = [
    ...petty,
    ...remainder('other', p.budget.subcontractActual + p.budget.otherActual, petty, p.id),
    ...billLines
  ];

  const base = p.budgetBaseline ?? p.budget;
  const view = (key: CostCategory, budget: number, lines: CostLine[]): CostCategoryView => ({
    key,
    budget,
    actual: round2(lines.reduce((s, l) => s + l.amount, 0)),
    lines: [...lines].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  });
  const categories = [
    view('materials', base.material, materials),
    view('labor', base.labor, labor),
    view('other', base.subcontract + base.other, other)
  ];
  const totalCost = round2(categories.reduce((s, c) => s + c.actual, 0));
  const { baseline, approvedChanges, current } = budgetFigures(p);
  const grossProfit = round2(p.value - totalCost);
  const actualOf = (key: CostCategory) => categories.find((c) => c.key === key)!.actual;
  const { codes, totals } = forecastByCode(
    p,
    { materials: actualOf('materials'), labor: actualOf('labor'), other: actualOf('other') },
    { materials: committedOnOrders(src.purchaseOrders ?? [], p.id) },
    projectProgress(p)
  );
  return {
    projectId: p.id,
    code: p.code,
    contractValue: p.value,
    recognizedRevenue: recognizedRevenue(p),
    approvedProgress: projectProgress(p),
    categories,
    totalCost,
    grossProfit,
    margin: p.value > 0 ? round2((grossProfit / p.value) * 100) : 0,
    baseline,
    approvedChanges,
    currentBudget: current,
    varianceVsBaseline: round2(baseline - totalCost),
    varianceVsCurrent: round2(current - totalCost),
    costCodes: codes,
    forecast: totals
  };
}
