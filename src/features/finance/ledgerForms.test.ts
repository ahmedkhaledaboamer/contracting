import { beforeEach, describe, expect, it } from 'vitest';
import type { PurchaseOrder } from '../../types/operations';
import { journalEntries } from '../../data/accounting';
import { bills, payments } from '../../data/finance';
import { fixedAssets } from '../../data/fixedAssets';
import { companyAssets } from '../../data/hr';
import { inventory } from '../../data/inventory';
import { purchaseOrders, stockMovements } from '../../data/procurement';
import { suppliers } from '../../data/suppliers';
import { mayCall } from '../../lib/accessPolicy';
import {
  accountByKey,
  balanceSheet,
  deleteStatement,
  importStatement,
  ledger,
  resetBooksForTests,
  round2,
  syncLedger,
  today,
  topUpPettyCash,
  trialBalance
} from '../accounting/engine';
import {
  disposeFixedAsset,
  registerFixedAsset,
  resetDepreciationForTests,
  resetRegisteredAssetsForTests
} from '../fixedAssets/engine';
import { createBill, requestBillPayment } from '../backoffice/engine';
import { receiveStock } from '../operations/engine';
import { closePurchaseOrderShort } from '../procurement/engine';
import {
  decideStockAdjustment,
  decideSupplierReturn,
  requestStockAdjustment,
  requestSupplierReturn
} from '../store/engine';
import { acceptBillMatch, billMatch, voidBill } from './engine';
import type { NewFixedAssetInput } from '../../types/fixedAssets';

const ACCOUNTANT = 'emp-13';
const OFFICER = 'emp-14';
const MANAGER = 'emp-46';
const GM = 'emp-1';

const balanceOf = (key: Parameters<typeof accountByKey>[0]) => ledger(accountByKey(key).id).closing;
const entriesBy = (prefix: string) => journalEntries.filter((e) => e.sourceKey?.startsWith(prefix));
const balanced = () => {
  const tb = trialBalance();
  expect(tb.difference).toBe(0);
  expect(balanceSheet().difference).toBe(0);
};

const assetInput = (over: Partial<NewFixedAssetInput> = {}): NewFixedAssetInput => ({
  name: 'Leica total station',
  category: 'tool',
  serial: `SN-${Math.random().toString(36).slice(2, 9)}`,
  purchaseDate: today(),
  cost: 10_000,
  vat: 'standard',
  usefulLifeMonths: 40,
  residualValue: 0,
  startDate: `${today().slice(0, 7)}-01`,
  assignable: false,
  source: 'bank',
  ...over
});

beforeEach(() => {
  resetBooksForTests();
  resetDepreciationForTests();
  resetRegisteredAssetsForTests();
  syncLedger();
});

describe('new fixed asset', () => {
  it('bought from the bank posts Dr asset and input VAT / Cr bank', () => {
    const bank = balanceOf('bank');
    const asset = registerFixedAsset(assetInput(), ACCOUNTANT);
    expect(asset.acquisition?.entryCode).toBeTruthy();
    expect(asset.costAccount).toBe('fixedAssets');
    expect(balanceOf('bank')).toBe(round2(bank - 10_500));
    const entry = journalEntries.find((e) => e.code === asset.acquisition?.entryCode)!;
    expect(entry.lines.find((l) => l.accountId === accountByKey('vatInput').id)?.debit).toBe(500);
    expect(fixedAssets[0].assetId).toBe(asset.assetId);
    balanced();
  });

  it('on credit raises a supplier bill that capitalises the asset; assignable assets go to HR', () => {
    const supplier = suppliers[0];
    const employee = companyAssets.find((a) => a.employeeId)!.employeeId!;
    const asset = registerFixedAsset(
      assetInput({
        category: 'vehicle',
        source: 'payables',
        supplierId: supplier.id,
        reference: 'INV-778',
        assignable: true,
        custodianId: employee
      }),
      ACCOUNTANT
    );
    const bill = bills.find((b) => b.id === asset.acquisition?.billId)!;
    expect(bill).toMatchObject({ amount: 10_500, fixedAssetId: asset.assetId, poCode: 'INV-778' });
    syncLedger();
    expect(entriesBy(`bill:${bill.id}`)[0].lines.some((l) => l.accountId === accountByKey('vehicles').id)).toBe(true);
    expect(companyAssets.find((a) => a.id === asset.assetId)).toMatchObject({
      status: 'assigned',
      employeeId: employee
    });
    // Assigned in HR: it cannot be disposed of until HR takes it back.
    expect(() =>
      disposeFixedAsset(
        { assetId: asset.assetId, date: today(), proceeds: 0, vat: 'none', method: 'bank', reason: 'Crashed' },
        ACCOUNTANT
      )
    ).toThrow('finForms.dispose.err.assigned');
    balanced();
  });

  it('links an existing bill: the expense posting is reversed and re-posted to the asset', () => {
    const bill = createBill({
      supplierId: suppliers[1].id,
      projectId: '',
      reference: 'FURN-1',
      amount: 2_100,
      issueDate: today(),
      dueDays: 30,
      vatTreatment: 'standard'
    });
    syncLedger();
    const expense = balanceOf('generalExpenses');
    const asset = registerFixedAsset(
      assetInput({ category: 'furniture', source: 'bill', billId: bill.id, cost: 0 }),
      ACCOUNTANT
    );
    expect(asset.cost).toBe(2_000);
    expect(balanceOf('generalExpenses')).toBe(round2(expense - 2_000));
    expect(balanceOf('officeEquipment')).toBe(2_000);
    expect(() => registerFixedAsset(assetInput({ source: 'bill', billId: bill.id, cost: 0 }), ACCOUNTANT)).toThrow(
      'finForms.asset.err.billNotLinkable'
    );
    expect(() => voidBill(bill.id, 'Wrong bill', ACCOUNTANT)).toThrow('finForms.void.err.asset');
    balanced();
  });

  it('validates the form rules', () => {
    expect(() => registerFixedAsset(assetInput({ residualValue: 10_000 }), ACCOUNTANT)).toThrow(
      'fixedAssets.err.values'
    );
    expect(() => registerFixedAsset(assetInput({ category: 'furniture', assignable: true }), ACCOUNTANT)).toThrow(
      'finForms.asset.err.notAssignable'
    );
    expect(() => registerFixedAsset(assetInput({ source: 'payables' }), ACCOUNTANT)).toThrow(
      'finForms.asset.err.supplierRequired'
    );
    expect(() => registerFixedAsset(assetInput({ startDate: '2025-01-01' }), ACCOUNTANT)).toThrow(
      'finForms.asset.err.startBeforePurchase'
    );
    const first = registerFixedAsset(assetInput({ serial: 'DUP-1' }), ACCOUNTANT);
    expect(first).toBeTruthy();
    expect(() => registerFixedAsset(assetInput({ serial: 'dup-1' }), ACCOUNTANT)).toThrow(
      'finForms.asset.err.serialTaken'
    );
    expect(mayCall('accountant', 'accounting', 'registerFixedAsset', false)).toBe(true);
    expect(mayCall('gm', 'accounting', 'registerFixedAsset', false)).toBe(false);
    expect(mayCall('ceo', 'accounting', 'disposeFixedAsset', false)).toBe(false);
  });
});

describe('disposal', () => {
  it('sells an asset: removes cost and accumulated depreciation, posts output VAT and the gain', () => {
    const asset = fixedAssets.find((a) => !companyAssets.some((h) => h.id === a.assetId && h.status === 'assigned'))!;
    const accumulated = asset.openingAccumulated;
    const bookValue = round2(asset.cost - accumulated);
    const done = disposeFixedAsset(
      {
        assetId: asset.assetId,
        date: today(),
        proceeds: bookValue + 100,
        vat: 'standard',
        method: 'bank',
        reason: 'Sold to staff'
      },
      ACCOUNTANT
    );
    expect(done.disposal).toMatchObject({ accumulated, bookValue, gainLoss: 100 });
    const entry = journalEntries.find((e) => e.code === done.disposal?.entryCode)!;
    const line = (key: Parameters<typeof accountByKey>[0]) =>
      entry.lines.find((l) => l.accountId === accountByKey(key).id);
    expect(line('accumulatedDepreciation')?.debit).toBe(accumulated);
    expect(line('fixedAssets')?.credit).toBe(asset.cost);
    expect(line('assetDisposalGain')?.credit).toBe(100);
    expect(line('vatOutput')?.credit).toBe(round2((bookValue + 100) * 0.05));
    expect(companyAssets.some((h) => h.id === asset.assetId)).toBe(false);
    expect(() =>
      disposeFixedAsset(
        { assetId: asset.assetId, date: today(), proceeds: 0, vat: 'none', method: 'bank', reason: 'Again' },
        ACCOUNTANT
      )
    ).toThrow('finForms.asset.err.disposed');
    balanced();
  });

  it('a write-off posts the book value as a loss', () => {
    const asset = registerFixedAsset(assetInput(), ACCOUNTANT);
    const done = disposeFixedAsset(
      { assetId: asset.assetId, date: today(), proceeds: 0, vat: 'none', method: 'bank', reason: 'Stolen from site' },
      ACCOUNTANT
    );
    expect(done.disposal?.gainLoss).toBe(-10_000);
    expect(balanceOf('assetDisposalLoss')).toBe(10_000);
    balanced();
  });
});

/** STR-03: a unit found by a count of a tracked item brings its serial number. */
const foundSerials = (item: { id: string; serialized?: boolean }, n: number) =>
  item.serialized ? { serials: Array.from({ length: n }, (_, i) => `FX-${item.id}-${i}`) } : {};

describe('stock count gain or loss', () => {
  it('posts the difference at unit cost once, with the count code as reference', () => {
    const item = inventory[3];
    const book = item.stock['wh-dubai'];
    const gain = requestStockAdjustment(
      {
        itemId: item.id,
        warehouseId: 'wh-dubai',
        countedQty: book + 2,
        reason: 'Found a carton',
        ...foundSerials(item, 2)
      },
      OFFICER
    );
    const approved = decideStockAdjustment(gain.id, true, MANAGER);
    expect(approved.value).toBe(round2(2 * item.unitCost));
    const entry = journalEntries.find((e) => e.sourceKey === `stockCount:${gain.id}`)!;
    expect(entry).toMatchObject({ reference: gain.code, code: approved.entryCode });
    expect(entry.lines.find((l) => l.accountId === accountByKey('inventory').id)?.debit).toBe(approved.value);
    expect(entry.lines.find((l) => l.accountId === accountByKey('stockGain').id)?.credit).toBe(approved.value);
    syncLedger();
    expect(entriesBy(`stockCount:${gain.id}`)).toHaveLength(1);

    const loss = requestStockAdjustment(
      { itemId: item.id, warehouseId: 'wh-dubai', countedQty: book - 1, reason: 'Broken unit' },
      OFFICER
    );
    decideStockAdjustment(loss.id, true, MANAGER);
    expect(balanceOf('stockLoss')).toBe(round2(3 * item.unitCost));
    balanced();
  });

  it('a rejected count posts nothing', () => {
    const item = inventory[4];
    const adj = requestStockAdjustment(
      {
        itemId: item.id,
        warehouseId: 'wh-dubai',
        countedQty: item.stock['wh-dubai'] + 5,
        reason: 'Recount',
        ...foundSerials(item, 5)
      },
      OFFICER
    );
    decideStockAdjustment(adj.id, false, MANAGER);
    syncLedger();
    expect(entriesBy(`stockCount:${adj.id}`)).toHaveLength(0);
  });
});

/** An approved order for two catalogue items, 10 units each at 100 AED, with 6 of the first received. */
function partlyReceivedOrder(): PurchaseOrder {
  const [a, b] = inventory.filter((i) => !i.serialized);
  const n = Math.floor(Math.random() * 1e6);
  const line = (item: (typeof inventory)[number], id: string) => ({
    id,
    system: item.system,
    name: item.name,
    brand: item.brand,
    model: item.model,
    qty: 10,
    unitCost: 100,
    unitPrice: 100,
    received: 0
  });
  const po: PurchaseOrder = {
    id: `po-t${n}`,
    code: `PO-T${n}`,
    rfqId: '',
    prId: '',
    mrId: '',
    projectId: '',
    supplierId: suppliers[0].id,
    status: 'approved',
    delivery: 'ordered',
    materialApproval: 'approved',
    lines: [line(a, `l1-${n}`), line(b, `l2-${n}`)],
    currency: 'AED',
    total: 2_000,
    paymentTerms: { en: '30 days', ar: '30 يومًا' },
    createdAt: new Date().toISOString(),
    eta: new Date().toISOString()
  };
  purchaseOrders.unshift(po);
  receiveStock({ poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: po.lines[0].id, qty: 6 }], by: OFFICER });
  createBill(
    {
      poId: po.id,
      supplierId: '',
      projectId: '',
      reference: `SINV-T${n}`,
      amount: 2_000,
      issueDate: today(),
      dueDays: 30,
      vatTreatment: 'standard'
    },
    ACCOUNTANT
  );
  return po;
}

describe('void bill, close short and return to supplier', () => {
  it('voids an unpaid bill, reverses its posting, then closes the order short', () => {
    const po = partlyReceivedOrder();
    const bill = bills.find((b) => b.poId === po.id)!;
    syncLedger();
    const payables = balanceOf('payables');
    expect(() => closePurchaseOrderShort(po.id, 'Supplier out of stock', OFFICER)).toThrow(
      'finForms.closeShort.err.billed'
    );
    expect(() => voidBill(bill.id, 'x', ACCOUNTANT)).toThrow('finForms.err.reason');
    voidBill(bill.id, 'Billed for the full order', ACCOUNTANT);
    expect(bill).toMatchObject({ status: 'void', amount: 0, voided: { amount: 2_000 } });
    syncLedger();
    expect(balanceOf('payables')).toBe(round2(payables - 2_000));
    syncLedger();
    expect(entriesBy(`supersede:`).filter((e) => e.sourceId === bill.id)).toHaveLength(1);

    const closed = closePurchaseOrderShort(po.id, 'Supplier out of stock', OFFICER);
    expect(closed).toMatchObject({ delivery: 'delivered', total: 600 });
    expect(closed.shortClose?.lines).toEqual([
      { lineId: po.lines[0].id, qty: 4 },
      { lineId: po.lines[1].id, qty: 10 }
    ]);
    // Nothing is billed until the supplier's invoice comes.
    expect(bills.filter((b) => b.poId === po.id && !b.voided)).toHaveLength(0);
    balanced();
  });

  it('refuses to void a bill with a payment requested or made', () => {
    const po = partlyReceivedOrder();
    const bill = bills.find((b) => b.poId === po.id)!;
    // Billed for more than arrived: management accepts it first, never whoever entered it.
    expect(billMatch(bill)).toMatchObject({ status: 'exception', reasons: ['overReceived'], received: 600 });
    expect(() => requestBillPayment(bill.id, 100, 'bank', 'SWIFT-1', ACCOUNTANT)).toThrow(
      'finance.bill.matchException'
    );
    expect(() => acceptBillMatch(bill.id, 'Advance agreed', ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    acceptBillMatch(bill.id, 'Advance agreed', GM);
    requestBillPayment(bill.id, 100, 'bank', 'SWIFT-1', ACCOUNTANT);
    expect(() => voidBill(bill.id, 'Duplicate bill', ACCOUNTANT)).toThrow('finForms.void.err.inFlight');
    payments.find((p) => p.billId === bill.id)!.status = 'recorded';
    bill.paid = 100;
    expect(() => voidBill(bill.id, 'Duplicate bill', ACCOUNTANT)).toThrow('finForms.void.err.paid');
    expect(mayCall('accountant', 'finance', 'voidBill', false)).toBe(true);
    expect(mayCall('procurementManager', 'finance', 'voidBill', false)).toBe(false);
  });

  it('returns goods: stock drops on approval by someone else and a debit note lowers the bill', () => {
    const po = partlyReceivedOrder();
    const item = inventory.find((i) => i.model === po.lines[0].model)!;
    const stock = item.stock['wh-dubai'];
    const bill = bills.find((b) => b.poId === po.id)!;
    expect(() =>
      requestSupplierReturn(
        { poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: po.lines[0].id, qty: 7 }], reason: 'Damaged' },
        OFFICER
      )
    ).toThrow('finForms.supplierReturn.err.moreThanReceived');
    const ret = requestSupplierReturn(
      { poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: po.lines[0].id, qty: 2 }], reason: 'Damaged' },
      OFFICER
    );
    expect(ret.value).toBe(200);
    expect(item.stock['wh-dubai']).toBe(stock);
    expect(() => decideSupplierReturn(ret.id, true, OFFICER)).toThrow();
    const own = requestSupplierReturn(
      { poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: po.lines[0].id, qty: 1 }], reason: 'Wrong model' },
      MANAGER
    );
    expect(() => decideSupplierReturn(own.id, true, MANAGER)).toThrow('proc.rules.ownRequest');

    syncLedger();
    const inventoryBefore = balanceOf('inventory');
    const done = decideSupplierReturn(ret.id, true, MANAGER);
    expect(item.stock['wh-dubai']).toBe(stock - 2);
    expect(stockMovements[0]).toMatchObject({ kind: 'out', qty: -2, ref: ret.code });
    expect(po.lines[0]).toMatchObject({ qty: 8, received: 4 });
    expect(po.total).toBe(1_800);
    expect(bill.amount).toBe(1_800);
    expect(done.debitNoteCode).toBe(bill.debitNotes?.[0].code);
    expect(balanceOf('inventory')).toBe(round2(inventoryBefore - round2(200 - (200 * 5) / 105)));
    balanced();
    decideSupplierReturn(own.id, false, GM);
  });
});

describe('petty cash top-up and statement delete', () => {
  it('tops up petty cash from the bank', () => {
    const petty = balanceOf('pettyCash');
    const r = topUpPettyCash({ amount: 5_000, date: today(), from: 'bank', reference: 'TOPUP-1' }, ACCOUNTANT);
    expect(r.entryCode).toBeTruthy();
    expect(balanceOf('pettyCash')).toBe(round2(petty + 5_000));
    expect(() => topUpPettyCash({ amount: 0, date: today(), from: 'bank', reference: '' }, ACCOUNTANT)).toThrow();
    balanced();
  });

  it('deletes an imported statement only while nothing is matched', () => {
    const s = importStatement(
      { fileName: 'wrong.csv', lines: [{ date: today(), description: 'x', reference: 'r', amount: 10 }] },
      ACCOUNTANT
    );
    deleteStatement(s.id, ACCOUNTANT);
    expect(() => deleteStatement(s.id, ACCOUNTANT)).toThrow();
  });
});
