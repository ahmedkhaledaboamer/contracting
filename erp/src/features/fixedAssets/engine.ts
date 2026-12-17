import type { SystemAccountKey } from '../../types/accounting';
import type { Bill } from '../../types/backoffice';
import {
  acquisitionSources,
  assignableCategories,
  fixedAssetCategories,
  type AssetChangeInput,
  type DepreciationRun,
  type DisposeFixedAssetInput,
  type FixedAsset,
  type FixedAssetCategory,
  type FixedAssetInput,
  type FixedAssetRegister,
  type FixedAssetRow,
  type NewFixedAssetInput
} from '../../types/fixedAssets';
import { depreciationRuns, fixedAssets } from '../../data/fixedAssets';
import { bills } from '../../data/finance';
import { companyAssets } from '../../data/hr';
import { employees } from '../../data/employees';
import { suppliers } from '../../data/suppliers';
import { accountingSettings } from '../../data/accounting';
import { must, nextSerial } from '../engineUtils';
import { nextCode } from '../../data/settings';
import {
  accountByKey,
  BOOKS_START,
  isClosed,
  postedLines,
  postRunEntry,
  round2,
  syncLedger,
  today
} from '../accounting/engine';

/**
 * Straight-line depreciation of the fixed asset register. The Accountant runs it once a month: one posted journal
 * entry with Dr depreciation expense / Cr accumulated depreciation for each asset, never twice for the same asset
 * and month, and never in a closed period. Depreciation is non-cash, so the cash flow statement adds it back.
 */

const monthOf = (date: string) => date.slice(0, 7);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** (cost − residual value) ÷ useful life in months. */
export const monthlyCharge = (a: Pick<FixedAsset, 'cost' | 'residualValue' | 'usefulLifeMonths'>) =>
  round2((a.cost - a.residualValue) / a.usefulLifeMonths);

const runLinesOf = (assetId: string, runs: DepreciationRun[]) =>
  runs.flatMap((r) => r.lines.filter((l) => l.assetId === assetId).map((l) => ({ month: r.month, amount: l.amount })));

/** Depreciation so far: what was charged before the books started plus every run. */
function accumulatedOf(a: FixedAsset, runs: DepreciationRun[] = depreciationRuns): number {
  const impaired = (a.changes ?? [])
    .filter((c) => c.kind === 'impairment' && c.status === 'approved')
    .reduce((s, c) => s + (c.amount ?? 0), 0);
  return round2(a.openingAccumulated + runLinesOf(a.assetId, runs).reduce((s, l) => s + l.amount, 0) + impaired);
}

/**
 * The charge for one month: the monthly amount, capped at what is left above the residual value. Nothing before the
 * start month, and nothing when the asset was already depreciated for that month.
 */
export function chargeFor(a: FixedAsset, month: string, runs: DepreciationRun[] = depreciationRuns): number {
  if (month < monthOf(a.startDate)) return 0;
  // Nothing in or after the month the asset left the books.
  if (a.disposal && month >= monthOf(a.disposal.date)) return 0;
  if (runLinesOf(a.assetId, runs).some((l) => l.month === month)) return 0;
  const remaining = round2(a.cost - a.residualValue - accumulatedOf(a, runs));
  if (remaining <= 0) return 0;
  return Math.min(monthlyCharge(a), remaining);
}

/** The last day of a yyyy-mm month. */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * Posts the month's depreciation for every asset not yet depreciated that month. The entry is dated the last day of
 * the month (today, for the current month). Refused for a closed period, a future month, a month before the books,
 * or when nothing is due.
 */
export function runDepreciation(month: string, actorId: string): DepreciationRun {
  if (!MONTH.test(month) || month < monthOf(BOOKS_START) || month > monthOf(today()))
    throw new Error('fixedAssets.err.month');
  const date = monthEnd(month) < today() ? monthEnd(month) : today();
  if (isClosed(date)) throw new Error('acct.err.periodClosed');
  const lines = fixedAssets
    .map((a) => ({ assetId: a.assetId, amount: chargeFor(a, month) }))
    .filter((l) => l.amount > 0);
  if (lines.length === 0)
    throw new Error(
      depreciationRuns.some((r) => r.month === month) ? 'fixedAssets.err.alreadyRun' : 'fixedAssets.err.nothingDue'
    );
  const codeOf = (assetId: string) => fixedAssets.find((a) => a.assetId === assetId)?.code ?? assetId;
  const sequence = depreciationRuns.filter((r) => r.month === month).length + 1;
  const reference = `DEP-${month}${sequence > 1 ? `-${sequence}` : ''}`;
  const entry = postRunEntry(
    {
      key: `depreciation:${month}:${sequence}`,
      date,
      source: 'depreciation',
      sourceCode: reference,
      reference,
      memo: `Depreciation for ${month} – ${lines.length} assets, straight-line`,
      lines: lines.flatMap((l) => [
        { key: 'depreciation' as const, debit: l.amount, credit: 0, memo: codeOf(l.assetId) },
        { key: 'accumulatedDepreciation' as const, debit: 0, credit: l.amount, memo: codeOf(l.assetId) }
      ])
    },
    actorId
  );
  const run: DepreciationRun = {
    id: `dep-${nextSerial()}`,
    month,
    entryId: entry.id,
    entryCode: entry.code,
    date: entry.date,
    total: round2(lines.reduce((s, l) => s + l.amount, 0)),
    lines,
    by: actorId,
    at: new Date().toISOString()
  };
  depreciationRuns.unshift(run);
  return run;
}

function assertNoChange(asset: FixedAsset) {
  if (asset.disposal) throw new Error('finForms.asset.err.disposed');
  if (asset.changes?.some((c) => c.status === 'pendingApproval')) throw new Error('fixedAssets.err.pending');
}

/** What an impairment may take: down to the residual value, no lower. */
function assertImpairment(asset: FixedAsset, kind: string, amount: number) {
  if (kind === 'impairment' && amount - (asset.cost - asset.residualValue - accumulatedOf(asset)) > 0.004)
    throw new Error('fixedAssets.err.impairment');
}

/**
 * ACC-05: the Accountant asks to add to an asset's cost, or to impair it. Nothing posts until management, never
 * whoever asked, approves.
 */
export function requestAssetChange(input: AssetChangeInput, actorId: string): FixedAsset {
  const asset = must(
    fixedAssets.find((a) => a.assetId === input.assetId),
    'Fixed asset'
  );
  assertNoChange(asset);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    input.date > today() ||
    input.date < (asset.purchaseDate ?? BOOKS_START)
  )
    throw new Error('finForms.dispose.err.date');
  if (isClosed(input.date)) throw new Error('acct.err.periodClosed');
  if (!['addition', 'impairment'].includes(input.kind)) throw new Error('validation.required');
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new Error('validation.required');
  if ((input.reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  assertImpairment(asset, input.kind, amount);
  asset.changes = [
    ...(asset.changes ?? []),
    {
      id: `fac-${nextSerial()}`,
      kind: input.kind,
      amount,
      date: input.date,
      method: input.method ?? 'bank',
      reason: input.reason.trim(),
      status: 'pendingApproval',
      by: actorId,
      at: new Date().toISOString()
    }
  ];
  return asset;
}

/** Approved, an addition goes on the cost (paid from bank or cash) and an impairment is an expense. */
export function decideAssetChange(assetId: string, changeId: string, approve: boolean, actorId: string): FixedAsset {
  const asset = must(
    fixedAssets.find((a) => a.assetId === assetId),
    'Fixed asset'
  );
  const change = asset.changes?.find((c) => c.id === changeId && c.status === 'pendingApproval');
  if (!change) throw new Error('fixedAssets.err.notPending');
  if (change.by === actorId) throw new Error('finance.blocked.ownRequest');
  const amount = change.amount ?? 0;
  if (approve) {
    assertImpairment(asset, change.kind, amount);
    const impaired = change.kind === 'impairment';
    const entry = postRunEntry(
      {
        key: `assetChange:${change.id}`,
        date: change.date ?? today(),
        source: 'fixedAsset',
        sourceCode: asset.code,
        reference: asset.code,
        memo: `${impaired ? 'Impairment of' : 'Added to'} ${asset.code} ${asset.name}: ${change.reason ?? ''}`,
        lines: impaired
          ? [
              { key: 'assetDisposalLoss', debit: amount, credit: 0, memo: asset.code },
              { key: 'accumulatedDepreciation', debit: 0, credit: amount, memo: asset.code }
            ]
          : [
              { key: asset.costAccount ?? 'fixedAssets', debit: amount, credit: 0, memo: asset.code },
              { key: change.method === 'cash' ? 'cashOnHand' : 'bank', debit: 0, credit: amount }
            ]
      },
      actorId
    );
    change.entryCode = entry.code;
    if (!impaired) asset.cost = round2(asset.cost + amount);
  }
  Object.assign(change, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: new Date().toISOString()
  });
  return asset;
}

/** ACC-05: past months not run yet with something to charge, oldest first. */
function missedMonths(): string[] {
  const start = fixedAssets.map((a) => monthOf(a.startDate)).sort()[0];
  if (!start) return [];
  const out: string[] = [];
  const first = start > monthOf(BOOKS_START) ? start : monthOf(BOOKS_START);
  for (let [y, m] = first.split('-').map(Number); ; m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month >= monthOf(today())) return out;
    if (!depreciationRuns.some((r) => r.month === month) && fixedAssets.some((a) => chargeFor(a, month) > 0))
      out.push(month);
  }
}

/** ACC-05: the register against the ledger, account by account. */
function reconciliation(): FixedAssetRegister['reconciliation'] {
  const own = fixedAssets.filter((a) => !a.disposal);
  return (['fixedAssets', 'vehicles', 'officeEquipment', 'accumulatedDepreciation'] as const).map((key) => {
    const accountId = accountByKey(key).id;
    const register = round2(
      key === 'accumulatedDepreciation'
        ? -own.reduce((s, a) => s + accumulatedOf(a), 0)
        : own.filter((a) => (a.costAccount ?? 'fixedAssets') === key).reduce((s, a) => s + a.cost, 0)
    );
    const ledger = round2(
      postedLines()
        .filter(({ line }) => line.accountId === accountId)
        .reduce((s, { line }) => s + line.debit - line.credit, 0)
    );
    return { accountId, key, register, ledger, difference: round2(register - ledger) };
  });
}

/**
 * Changes an asset's depreciation settings. Months already run stay as posted; the new charge applies from now on.
 * The cost is in the ledger, so it changes only through an approved addition or impairment (ACC-05).
 */
export function setFixedAsset(input: FixedAssetInput, actorId = ''): FixedAsset {
  const asset = must(
    fixedAssets.find((a) => a.assetId === input.assetId),
    'Fixed asset'
  );
  if (asset.disposal) throw new Error('finForms.asset.err.disposed');
  const cost = round2(input.cost);
  const residual = round2(input.residualValue);
  if (!(cost > 0) || residual < 0 || residual >= cost) throw new Error('fixedAssets.err.values');
  if (!Number.isInteger(input.usefulLifeMonths) || input.usefulLifeMonths < 1 || input.usefulLifeMonths > 600)
    throw new Error('fixedAssets.err.life');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) throw new Error('fixedAssets.err.start');
  if (accumulatedOf(asset) > cost - residual) throw new Error('fixedAssets.err.belowAccumulated');
  if (Math.abs(cost - asset.cost) > 0.004) throw new Error('fixedAssets.err.costFixed');
  const settings = (a: { residualValue: number; usefulLifeMonths: number; startDate: string }) => ({
    residualValue: a.residualValue,
    usefulLifeMonths: a.usefulLifeMonths,
    startDate: a.startDate
  });
  const before = settings(asset);
  const after = settings({ ...input, residualValue: residual });
  if (JSON.stringify(before) !== JSON.stringify(after))
    asset.changes = [
      ...(asset.changes ?? []),
      {
        id: `fac-${nextSerial()}`,
        kind: 'settings',
        before,
        after,
        status: 'approved',
        by: actorId,
        at: new Date().toISOString()
      }
    ];
  Object.assign(asset, {
    cost,
    residualValue: residual,
    usefulLifeMonths: input.usefulLifeMonths,
    startDate: input.startDate
  });
  return asset;
}

/** The register with each asset's monthly charge, accumulated depreciation and book value, and the runs. */
export function fixedAssetRegister(): FixedAssetRegister {
  const assets: FixedAssetRow[] = fixedAssets.map((a) => {
    const accumulated = accumulatedOf(a);
    const months = runLinesOf(a.assetId, depreciationRuns).map((l) => l.month);
    return {
      ...a,
      monthlyCharge: monthlyCharge(a),
      accumulated,
      bookValue: a.disposal ? 0 : round2(a.cost - accumulated),
      lastMonth: months.sort().pop(),
      fullyDepreciated: accumulated >= round2(a.cost - a.residualValue),
      disposed: Boolean(a.disposal)
    };
  });
  return { assets, runs: depreciationRuns, missed: missedMonths(), reconciliation: reconciliation() };
}

/** Demo data: last month's depreciation is already run, so the books and the cash flow show it. */
export function seedDepreciation() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const month = d.toISOString().slice(0, 7);
  if (depreciationRuns.some((r) => r.month === month) || isClosed(monthEnd(month))) return;
  runDepreciation(month, 'emp-13');
}

/** For tests: forgets every run. */
export function resetDepreciationForTests() {
  depreciationRuns.length = 0;
}

/* ---------- acquisition and disposal ---------- */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const vatOn = (net: number, vat: 'standard' | 'none') =>
  vat === 'standard' ? round2((net * accountingSettings.vatRate) / 100) : 0;

/** The asset account a category is carried in. */
function costAccountFor(category: FixedAssetCategory): SystemAccountKey {
  if (category === 'vehicle') return 'vehicles';
  if (category === 'tool') return 'fixedAssets';
  return 'officeEquipment';
}

/** Net (before VAT) and VAT of a supplier bill, from its VAT treatment. */
function billNet(bill: Pick<Bill, 'amount' | 'vatTreatment'>): { net: number; vat: number } {
  const rate = accountingSettings.vatRate;
  const vat = (bill.vatTreatment ?? 'standard') === 'standard' ? round2((bill.amount * rate) / (100 + rate)) : 0;
  return { net: round2(bill.amount - vat), vat };
}

/** Supplier bills an asset can be linked to: entered by Accounts, not voided, not already linked to an asset. */
const linkableBills = () => bills.filter((b) => !b.poId && !b.voided && !b.fixedAssetId && b.amount > 0);

/**
 * Registers a fixed asset the company bought and posts the purchase: Dr the asset account (and recoverable input VAT)
 * / Cr bank or cash at once; on credit, a supplier bill is raised (Dr asset / Cr payables through the payables ledger);
 * or an existing supplier bill entered by Accounts is reclassified from expense to the asset. An assignable asset is
 * also added to HR › Company assets, assigned to the custodian when one is given.
 */
export function registerFixedAsset(input: NewFixedAssetInput, actorId: string): FixedAsset {
  const name = (input.name ?? '').trim();
  const serial = (input.serial ?? '').trim();
  if (name.length < 2 || !serial) throw new Error('validation.required');
  if (!fixedAssetCategories.includes(input.category)) throw new Error('validation.required');
  if (!acquisitionSources.includes(input.source)) throw new Error('validation.required');
  if (!DATE.test(input.purchaseDate ?? '') || input.purchaseDate > today() || input.purchaseDate < BOOKS_START)
    throw new Error('finForms.asset.err.purchaseDate');
  if (!DATE.test(input.startDate ?? '') || monthOf(input.startDate) < monthOf(input.purchaseDate))
    throw new Error('finForms.asset.err.startBeforePurchase');
  if (!Number.isInteger(input.usefulLifeMonths) || input.usefulLifeMonths < 1 || input.usefulLifeMonths > 600)
    throw new Error('fixedAssets.err.life');
  const taken = [...companyAssets.map((a) => a.serial), ...fixedAssets.map((a) => a.serial ?? '')].map((x) =>
    x.toLowerCase()
  );
  if (taken.includes(serial.toLowerCase())) throw new Error('finForms.asset.err.serialTaken');
  const assignable = Boolean(input.assignable);
  if (assignable && !assignableCategories.includes(input.category)) throw new Error('finForms.asset.err.notAssignable');
  const custodianId = input.custodianId || undefined;
  if (custodianId && !assignable) throw new Error('finForms.asset.err.custodianNeedsHr');
  if (custodianId && !employees.some((e) => e.id === custodianId)) throw new Error('validation.required');

  // What it cost: from the linked bill, or as entered.
  const bill = input.source === 'bill' ? bills.find((b) => b.id === input.billId) : undefined;
  if (input.source === 'bill') {
    if (!bill) throw new Error('finForms.asset.err.billRequired');
    if (!linkableBills().includes(bill)) throw new Error('finForms.asset.err.billNotLinkable');
  }
  const fromBill = bill ? billNet(bill) : undefined;
  const cost = fromBill ? fromBill.net : round2(input.cost);
  const vat = fromBill ? fromBill.vat : vatOn(cost, input.vat);
  const residual = round2(input.residualValue);
  if (!(cost > 0) || residual < 0 || residual >= cost) throw new Error('fixedAssets.err.values');
  const supplierId = bill?.supplierId ?? (input.supplierId || undefined);
  if (supplierId && !suppliers.some((x) => x.id === supplierId)) throw new Error('validation.required');
  if (input.source === 'payables' && !supplierId) throw new Error('finForms.asset.err.supplierRequired');
  const reference = (input.reference ?? '').trim();
  if (input.source === 'payables' && !reference) throw new Error('finForms.asset.err.referenceRequired');

  const n = nextSerial();
  const assetId = assignable ? `as-${n}` : `fa-${n}`;
  const code = nextCode('asset');
  const costAccount = costAccountFor(input.category);
  const at = new Date().toISOString();

  // Post first: a closed period refuses the purchase before anything is recorded.
  let entryCode: string | undefined;
  if (input.source === 'bank' || input.source === 'cash') {
    const entry = postRunEntry(
      {
        key: `assetPurchase:${assetId}`,
        date: input.purchaseDate,
        source: 'fixedAsset',
        sourceCode: code,
        reference: reference || code,
        memo: `Fixed asset bought – ${code} ${name}`,
        lines: [
          {
            key: costAccount,
            debit: cost,
            credit: 0,
            memo: code,
            taxBase: cost,
            vatTreatment: vat > 0 ? 'standard' : 'outOfScope',
            vatSide: 'input'
          },
          { key: 'vatInput', debit: vat, credit: 0, taxBase: cost, vatTreatment: 'standard' },
          { key: input.source === 'bank' ? 'bank' : 'cashOnHand', debit: 0, credit: round2(cost + vat) }
        ]
      },
      actorId
    );
    entryCode = entry.code;
  }

  let linked: Bill | undefined = bill;
  if (input.source === 'payables' && supplierId) {
    const b = nextSerial();
    linked = {
      id: `bill-${b}`,
      code: nextCode('bill'),
      poId: '',
      poCode: reference,
      supplierId,
      projectId: '',
      currency: 'AED',
      amount: round2(cost + vat),
      vatTreatment: vat > 0 ? 'standard' : 'outOfScope',
      paid: 0,
      issueDate: new Date(input.purchaseDate).toISOString(),
      dueDate: new Date(new Date(input.purchaseDate).getTime() + 30 * 86_400_000).toISOString(),
      status: 'open',
      fixedAssetId: assetId
    };
    bills.unshift(linked);
  }
  if (input.source === 'bill' && bill) {
    // Re-posts the bill: its expense posting is reversed and the net amount goes to the asset account.
    bill.fixedAssetId = assetId;
    bill.revision = (bill.revision ?? 0) + 1;
  }

  if (assignable)
    companyAssets.unshift({
      id: assetId,
      code,
      kind: input.category as (typeof companyAssets)[number]['kind'],
      name,
      serial,
      employeeId: custodianId,
      assignedAt: custodianId ? at : undefined,
      status: custodianId ? 'assigned' : 'available'
    });

  const asset: FixedAsset = {
    assetId,
    code,
    name,
    kind: input.category,
    cost,
    residualValue: residual,
    usefulLifeMonths: input.usefulLifeMonths,
    startDate: input.startDate,
    openingAccumulated: 0,
    serial,
    purchaseDate: input.purchaseDate,
    supplierId,
    location: (input.location ?? '').trim() || undefined,
    custodianId,
    inHr: assignable,
    costAccount,
    acquisition: {
      source: input.source,
      vat,
      reference: reference || undefined,
      billId: linked?.id,
      billCode: linked?.code,
      entryCode,
      by: actorId,
      at
    }
  };
  fixedAssets.unshift(asset);
  if (linked) syncLedger();
  return asset;
}

/**
 * Sells or writes off an asset. The entry takes the cost and the accumulated depreciation off the books, records the
 * proceeds (with 5% output VAT when charged) and posts the difference to gain or loss on disposal. Refused when the
 * asset is still assigned in HR, or when depreciation was already run for the disposal month or later.
 */
export function disposeFixedAsset(input: DisposeFixedAssetInput, actorId: string): FixedAsset {
  const asset = must(
    fixedAssets.find((a) => a.assetId === input.assetId),
    'Fixed asset'
  );
  assertNoChange(asset);
  if (!DATE.test(input.date ?? '') || input.date > today() || input.date < BOOKS_START)
    throw new Error('finForms.dispose.err.date');
  if (input.date < (asset.purchaseDate ?? BOOKS_START)) throw new Error('finForms.dispose.err.beforePurchase');
  const proceeds = round2(Number(input.proceeds));
  if (!(proceeds >= 0)) throw new Error('validation.invalid');
  const reason = (input.reason ?? '').trim();
  if (reason.length < 3) throw new Error('finForms.err.reason');
  const month = monthOf(input.date);
  if (runLinesOf(asset.assetId, depreciationRuns).some((l) => l.month >= month))
    throw new Error('finForms.dispose.err.depreciatedAfter');
  const hr = companyAssets.find((a) => a.id === asset.assetId);
  if (hr?.status === 'assigned') throw new Error('finForms.dispose.err.assigned');

  const accumulated = accumulatedOf(asset);
  const bookValue = round2(asset.cost - accumulated);
  const vat = proceeds > 0 ? vatOn(proceeds, input.vat) : 0;
  const gainLoss = round2(proceeds - bookValue);
  const cash: SystemAccountKey = input.method === 'cash' ? 'cashOnHand' : 'bank';
  const entry = postRunEntry(
    {
      key: `assetDisposal:${asset.assetId}`,
      date: input.date,
      source: 'fixedAsset',
      sourceCode: asset.code,
      reference: asset.code,
      memo: `Fixed asset ${proceeds > 0 ? 'sold' : 'written off'} – ${asset.code} ${asset.name}: ${reason}`,
      lines: [
        { key: cash, debit: round2(proceeds + vat), credit: 0 },
        { key: 'accumulatedDepreciation', debit: accumulated, credit: 0, memo: asset.code },
        { key: asset.costAccount ?? 'fixedAssets', debit: 0, credit: asset.cost, memo: asset.code },
        { key: 'vatOutput', debit: 0, credit: vat, taxBase: proceeds, vatTreatment: 'standard' },
        gainLoss >= 0
          ? { key: 'assetDisposalGain', debit: 0, credit: gainLoss }
          : { key: 'assetDisposalLoss', debit: -gainLoss, credit: 0 }
      ]
    },
    actorId
  );
  asset.disposal = {
    date: input.date,
    proceeds,
    vat,
    method: input.method,
    reason,
    accumulated,
    bookValue,
    gainLoss,
    entryCode: entry.code,
    by: actorId,
    at: new Date().toISOString()
  };
  // Gone from the company: HR can no longer assign it.
  if (hr) companyAssets.splice(companyAssets.indexOf(hr), 1);
  return asset;
}

/** For tests: removes assets registered after the seed and undoes disposals. */
export function resetRegisteredAssetsForTests() {
  for (let i = fixedAssets.length - 1; i >= 0; i--) {
    const a = fixedAssets[i];
    if (a.acquisition) fixedAssets.splice(i, 1);
    else delete a.disposal;
  }
}
