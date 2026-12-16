import { describe, expect, it } from 'vitest';
import { toCsv } from '../../../lib/readSpreadsheet';
import { applyLegacyImport, previewLegacyImport } from '../../../mocks/legacyImportStore';
import { amcContracts, devices, invoices, payments, pettyCash, preventiveVisits } from '../../../data/finance';
import { clients } from '../../../data/clients';
import { employees } from '../../../data/employees';
import { inventory } from '../../../data/inventory';
import { purchaseOrders } from '../../../data/procurement';
import { projects } from '../../../data/projects';
import { suppliers } from '../../../data/suppliers';
import { journalEntries } from '../../../data/accounting';
import { syncLedger } from '../../accounting/engine';
import { sensitiveAuditLog } from '../../security/audit';
import { isAdvance, isSettled } from '../../../types/backoffice';
import { applyDeviceWarranty } from '../../service/warranty';
import { supplierRatingBasis } from '../../procurement/supplierRating';
import { canImportEntity, importExamples, importTemplates, type ImportEntity } from '../contracts';

const ACCOUNTANT = 'emp-acc-test';
const csvOf = (entity: ImportEntity, rows: string[][]) => toCsv([importTemplates[entity], ...rows]);
const preview = (entity: ImportEntity, rows: string[][]) =>
  previewLegacyImport({
    entity,
    csv: csvOf(entity, rows),
    mapping: Object.fromEntries(importTemplates[entity].map((f) => [f, f])),
    existing: [],
    addsOnly: true,
    actorId: ACCOUNTANT
  });

const client = clients[0];
const other = clients[1];
const item = inventory[0];
const supplier = suppliers[0];
const project = projects[0];
const employee = employees[0];

function oldInvoice(code: string, paid: number, migrated = true) {
  invoices.unshift({
    ...invoices.find((i) => i.clientId === client.id)!,
    id: `inv-test-${code}`,
    code,
    clientId: client.id,
    total: 1050,
    paid,
    status: 'partial',
    migrated
  });
}

describe('finance history imports', () => {
  it('lets the department head, the CEO and the GM import, and lists a template example per kind', () => {
    expect(canImportEntity('accountant', 'receipts')).toBe(true);
    expect(canImportEntity('accountant', 'purchaseOrders')).toBe(false);
    expect(canImportEntity('procurementOfficer', 'purchaseOrders')).toBe(true);
    expect(canImportEntity('maintenanceManager', 'warranties')).toBe(true);
    expect(canImportEntity('ceo', 'pettyCash')).toBe(true);
    expect(canImportEntity('salesManager', 'receipts')).toBe(false);
    (['receipts', 'purchaseOrders', 'pettyCash', 'preventiveVisits', 'warranties'] as const).forEach((entity) =>
      importExamples[entity].forEach((row) => expect(row).toHaveLength(importTemplates[entity].length))
    );
  });

  it('imports receipts for reference only: no ledger, no cash, no change to the invoice', () => {
    oldInvoice('INV-T-1', 700);
    oldInvoice('INV-T-LIVE', 0, false);
    syncLedger();
    const entries = journalEntries.length;
    const dry = preview('receipts', [
      ['RCT-T-1', '', 'INV-T-1', '2026-01-10', '400', 'Bank', 'TRF-1'],
      ['RCT-T-2', client.code, 'INV-T-1', '2026-01-20', '200', 'cash', ''],
      ['RCT-T-3', other.code, '', '2026-01-05', '300', 'cheque', ''],
      ['RCT-T-4', other.code, 'INV-T-1', '2026-01-05', '1', 'card', ''],
      ['RCT-T-5', '', 'INV-T-LIVE', '2026-01-05', '1', 'card', ''],
      ['RCT-T-6', '', '', '2999-01-01', '0', 'crypto', ''],
      ['RCT-T-1', client.code, '', '2026-01-10', '5', 'bank', '']
    ]);
    expect([dry.toCreate, dry.rejected]).toEqual([3, 4]);
    expect(dry.rows[3].errors).toEqual(['migration.errors.invoiceClient']);
    expect(dry.rows[4].errors).toEqual(['migration.errors.invoiceNotImported']);
    expect(dry.rows[5].errors).toEqual([
      'migration.missing.client',
      'migration.errors.futureDate',
      'migration.errors.amount',
      'migration.errors.receiptMethod'
    ]);
    expect(dry.rows[6].errors).toEqual(['migration.errors.duplicateInFile']);
    applyLegacyImport(dry.id, ACCOUNTANT);

    const receipt = payments.find((p) => p.code === 'RCT-T-1')!;
    expect([receipt.status, receipt.migrated, receipt.method]).toEqual(['imported', true, 'bank']);
    expect(isSettled(receipt)).toBe(false);
    expect(isAdvance(payments.find((p) => p.code === 'RCT-T-3')!)).toBe(false);
    const invoice = invoices.find((i) => i.code === 'INV-T-1')!;
    expect([invoice.paid, invoice.status]).toEqual([700, 'partial']);
    syncLedger();
    expect(journalEntries.length).toBe(entries);
    expect(sensitiveAuditLog.some((e) => e.target === 'RCT-T-1')).toBe(true);

    const again = preview('receipts', [
      ['RCT-T-9', '', 'INV-T-1', '2026-01-10', '101', 'bank', ''],
      ['RCT-T-1', '', 'INV-T-1', '2026-01-10', '1', 'bank', '']
    ]);
    expect(again.rows[0].errors).toEqual(['migration.errors.receiptsAbovePaid']);
    expect(again.rows[1].errors).toContain('migration.errors.exists');
  });

  it('imports purchase orders line by line, approved, without moving stock', () => {
    const stock = { ...item.stock };
    const rating = supplierRatingBasis(supplier);
    const second = inventory[1];
    const dry = preview('purchaseOrders', [
      ['PO-T-1', supplier.code, '', '2026-01-01', '2026-01-20', 'closed', item.sku, '10', '5.5', ''],
      ['PO-T-1', supplier.code, '', '2026-01-01', '2026-01-20', 'closed', second.sku, '2', '100', '2'],
      ['PO-T-2', supplier.code, '', '2026-02-01', '', 'Open', item.sku, '4', '5', '1'],
      ['PO-T-3', supplier.code, '', '2026-02-01', '', 'open', item.sku, '4', '5', '9'],
      ['PO-T-4', 'SUP-NOBODY', 'PRJ-NOBODY', '2026-02-01', '2026-01-01', 'shipped', 'SKU-NOBODY', '0', '0', ''],
      ['PO-T-5', supplier.code, '', '2026-02-01', '', 'closed', item.sku, '4', '5', '1'],
      ['PO-T-6', supplier.code, '', '2026-02-01', '', 'open', item.sku, '4', '5', ''],
      ['PO-T-6', supplier.code, '', '2026-02-02', '', 'open', second.sku, '4', '5', '']
    ]);
    expect([dry.toCreate, dry.rejected]).toEqual([3, 5]);
    expect(dry.rows[3].errors).toEqual(['migration.errors.receivedAboveQty']);
    expect(dry.rows[4].errors).toEqual([
      'migration.errors.unknownSupplier',
      'migration.errors.unknownProject',
      'migration.errors.dateOrder',
      'migration.errors.poStatus',
      'migration.errors.unknownItem',
      'migration.errors.quantity',
      'migration.errors.amount'
    ]);
    expect(dry.rows[5].errors).toEqual(['migration.errors.closedNotReceived']);
    expect(dry.rows[6].errors).toEqual(['migration.errors.poHeaderMismatch']);
    applyLegacyImport(dry.id, ACCOUNTANT);

    const closed = purchaseOrders.find((o) => o.code === 'PO-T-1')!;
    expect([closed.status, closed.delivery, closed.migrated, closed.lines.length, closed.total]).toEqual([
      'approved',
      'delivered',
      true,
      2,
      255
    ]);
    const open = purchaseOrders.find((o) => o.code === 'PO-T-2')!;
    expect([open.delivery, open.lines[0].received, open.materialApproval]).toEqual(['partial', 1, 'approved']);
    expect(item.stock).toEqual(stock);
    expect(supplierRatingBasis(supplier)).toEqual(rating);
    const again = preview('purchaseOrders', [
      ['PO-T-1', supplier.code, '', '2026-01-01', '2026-01-20', 'closed', item.sku, '10', '5.5', '']
    ]);
    expect(again.rows[0].errors).toContain('migration.errors.exists');
  });

  it('keeps petty cash history out of the balance and the ledger', () => {
    syncLedger();
    const entries = journalEntries.length;
    const dry = preview('pettyCash', [
      ['PC-T-1', employee.code, '', 'Fuel', 'Site visit', '150.5', '2026-01-10'],
      ['PC-T-2', 'EMP-NOBODY', 'PRJ-NOBODY', 'Fuel', '', '-1', '2999-01-01']
    ]);
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.unknownEmployee',
      'migration.errors.unknownProject',
      'migration.errors.amount',
      'migration.errors.futureDate'
    ]);
    applyLegacyImport(dry.id, ACCOUNTANT);
    const row = pettyCash.find((p) => p.code === 'PC-T-1')!;
    expect([row.status, row.migrated, row.employeeId]).toEqual(['imported', true, employee.id]);
    syncLedger();
    expect(journalEntries.length).toBe(entries);
  });

  it('adds done preventive visits to a contract and devices with the old warranty dates', () => {
    amcContracts.unshift({ ...amcContracts[0], id: 'amc-test-1', code: 'AMC-T-1', clientId: client.id });
    const visits = preview('preventiveVisits', [
      ['PV-T-1', 'amc-t-1', '2026-02-01', '', 'All fine'],
      ['PV-T-2', 'AMC-NOBODY', '2999-01-01', 'EMP-NOBODY', '']
    ]);
    expect(visits.rows[1].errors).toEqual([
      'migration.errors.unknownAmc',
      'migration.errors.futureDate',
      'migration.errors.unknownEmployee'
    ]);
    applyLegacyImport(visits.id, ACCOUNTANT);
    const visit = preventiveVisits.find((v) => v.code === 'PV-T-1')!;
    expect([visit.status, visit.migrated, visit.amcId, visit.clientId]).toEqual([
      'done',
      true,
      'amc-test-1',
      client.id
    ]);

    const dry = preview('warranties', [
      ['sn-t-1', item.sku, project.code, '', '2025-06-01', '2027-05-31'],
      ['SN-T-2', 'SKU-NOBODY', 'PRJ-NOBODY', 'teleport', '2025-06-01', '2025-01-01']
    ]);
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.unknownItem',
      'migration.errors.unknownProject',
      'migration.errors.system',
      'migration.errors.dateOrder'
    ]);
    applyLegacyImport(dry.id, ACCOUNTANT);
    const device = devices.find((d) => d.serial === 'SN-T-1')!;
    expect([
      device.warrantyStart,
      device.warrantyEnd,
      device.warrantyMonths,
      device.warrantySource,
      device.system
    ]).toEqual(['2025-06-01', '2027-05-31', 24, 'imported', item.system]);
    applyDeviceWarranty(device, { ...project, handover: { signedAt: '2026-01-01T00:00:00Z' } as never });
    expect(device.warrantyEnd).toBe('2027-05-31');
    expect(
      preview('warranties', [['SN-T-1', item.sku, project.code, '', '2025-06-01', '2027-05-31']]).rows[0].errors
    ).toContain('migration.errors.exists');
  });
});
