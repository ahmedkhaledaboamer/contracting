import { describe, expect, it } from 'vitest';
import { contracts } from '../../data/chain';
import { devices, invoices, payments } from '../../data/finance';
import { materialRequests, purchaseRequests, stockReservations } from '../../data/procurement';
import { projects } from '../../data/projects';
import { inventory } from '../../data/inventory';
import { suppliers } from '../../data/suppliers';
import type { MaterialRequest, PurchaseOrder, StockReservation } from '../../types/operations';
import { openBalance } from '../../utils/finance';
import { answerCreditRequest, replaceDevice, requestCreditNote } from '../backoffice/engine';
import { captureLead, decideStartException, requestStartException } from '../handoff/engine';
import { addSupplier, setProjectStatus } from '../operations/engine';
import { skipsStep } from '../projects/readiness';
import { readBins } from '../store/bins';
import { decideReservationMove, requestReservationMove } from '../store/reservationMoves';
import { overBoq } from './boqCover';
import { createManualPurchaseRequest, decideSupplier } from './engine';
import { lastPrices, spendByCentre } from './spend';

const CEO = 'emp-1';
const GM = 'emp-2';
const SALES = 'emp-4';
const ACCOUNTANT = 'emp-13';
const OFFICER = 'emp-14';
const STOREKEEPER = 'emp-43';
const PROCUREMENT = 'emp-46';

describe('suppliers (PRE-04)', () => {
  it('wait for someone else, refuse a duplicate and keep what was changed', () => {
    const base = { ...suppliers[0], name: { en: 'Test Cables', ar: 'كابلات' }, trn: '100 123456 789012' };
    const s = addSupplier({ ...base, iban: undefined, bankName: undefined, swift: undefined }, OFFICER);
    expect(s).toMatchObject({ status: 'pending', trn: '100123456789012' });
    const copy = { ...base, name: { en: 'Other', ar: 'آخر' } };
    expect(() => addSupplier(copy, OFFICER)).toThrow('proc.sup.err.sameTrn');
    expect(() => addSupplier({ ...copy, trn: '12' }, OFFICER)).toThrow('proc.sup.err.trn');
    expect(() => decideSupplier(s.id, true, '', OFFICER)).toThrow('proc.sup.err.own');
    expect(() => decideSupplier(s.id, false, '', PROCUREMENT)).toThrow('proc.sup.err.reason');
    // A material supplier: Pre-sales approves it technically first.
    expect(() => decideSupplier(s.id, true, '', PROCUREMENT)).toThrow('proc.sup.err.technicalFirst');
    decideSupplier(s.id, true, 'Datasheets fit', 'emp-10');
    expect(s).toMatchObject({ status: 'pending', technicalApproval: { by: 'emp-10', approved: true } });
    decideSupplier(s.id, true, '', PROCUREMENT);
    expect(s.status).toBe('active');
    expect(s.history?.[0]).toMatchObject({ by: PROCUREMENT, changes: { status: ['pending', 'active'] } });
  });

  it('show the last price and the one before', () => {
    const order = (createdAt: string, unitPrice: number) =>
      ({ status: 'approved', createdAt, lines: [{ model: 'X-1', unitPrice }] }) as unknown as PurchaseOrder;
    expect(lastPrices([order('2026-02-01', 12), order('2026-01-01', 10)])).toEqual([
      { model: 'X-1', price: 12, before: 10, date: '2026-02-01' }
    ]);
  });
});

describe('purchases that are not for a project (SRF-02)', () => {
  const request = (extra: object) =>
    createManualPurchaseRequest(
      { neededBy: '2026-12-30', reason: 'Desk cables', lines: [{ itemId: inventory[0].id, qty: 2 }], ...extra },
      OFFICER
    );

  it('need cost centres that add up to 100', () => {
    expect(() => request({ purpose: 'office' })).toThrow('proc.pr.err.costCentres');
    expect(() => request({ purpose: 'project' })).toThrow('proc.pr.err.purpose');
    const part = [{ id: 'office', percent: 60 }];
    expect(() => request({ purpose: 'office', costCentres: part })).toThrow('proc.pr.err.costCentres');
    const pr = request({ purpose: 'office', costCentres: [...part, { id: 'marketing', percent: 40 }] });
    const spent = spendByCentre([pr]);
    expect(spent.map((r) => r.id)).toEqual(['office', 'marketing']);
    expect(spent[0].value).toBeCloseTo(pr.value * 0.6);
    expect(spendByCentre([{ ...pr, status: 'rejected' }])).toEqual([]);
  });
});

describe('reserved stock (STR-01)', () => {
  it('moves to a request that misses it once someone else approves, and is bought again for the giver', () => {
    const item = inventory[0];
    const line = { id: 'l', system: item.system, name: item.name, brand: item.brand, model: item.model, unitCost: 5 };
    const base = { requestedBy: OFFICER, neededBy: '2026-12-30', createdAt: '2026-12-01', currency: 'AED' as const };
    const [a, b] = projects;
    const giver: MaterialRequest = {
      ...base,
      id: 'mv-a',
      code: 'MV-A',
      projectId: a.id,
      status: 'reserved',
      lines: [{ ...line, qty: 3, inStock: 3 }]
    };
    const taker: MaterialRequest = {
      ...base,
      id: 'mv-b',
      code: 'MV-B',
      projectId: b.id,
      status: 'inProcurement',
      lines: [{ ...line, qty: 3, inStock: 0 }]
    };
    materialRequests.push(giver, taker);
    purchaseRequests.push({
      id: 'mv-pr',
      code: 'MV-PR',
      mrId: taker.id,
      projectId: b.id,
      status: 'pending',
      createdAt: '2026-12-01',
      currency: 'AED',
      value: 15
    });
    stockReservations.push({
      id: 'mv-r',
      itemId: item.id,
      name: item.name,
      model: item.model,
      qty: 3,
      warehouseId: 'dubai',
      projectId: a.id,
      mrId: giver.id,
      status: 'open'
    } as StockReservation);
    const ask = { reservationId: 'mv-r', toMrId: taker.id, qty: 3 };
    expect(() => requestReservationMove({ ...ask, reason: '' }, STOREKEEPER)).toThrow('proc.move.err.reason');
    const move = requestReservationMove({ ...ask, reason: 'Urgent handover' }, STOREKEEPER);
    expect(() => requestReservationMove({ ...ask, reason: 'Again' }, STOREKEEPER)).toThrow('proc.move.err.pending');
    expect(() => decideReservationMove(move.id, true, STOREKEEPER)).toThrow();
    decideReservationMove(move.id, true, PROCUREMENT);
    expect(stockReservations.find((r) => r.id === 'mv-r')).toMatchObject({ mrId: taker.id, qty: 3 });
    expect(taker.status).toBe('reserved');
    const again = materialRequests.find((m) => m.projectId === a.id && m.note === 'Urgent handover');
    expect(again).toMatchObject({ status: 'inProcurement', lines: [{ qty: 3, inStock: 0 }] });
    expect(purchaseRequests.some((r) => r.mrId === again?.id)).toBe(true);
  });

  it('reads the shelf of each warehouse', () => {
    const houses = [
      { id: 'dubai', name: { en: 'Dubai', ar: 'دبي' } },
      { id: 'sharjah', name: { en: 'Sharjah', ar: 'الشارقة' } }
    ] as Parameters<typeof readBins>[1];
    expect(readBins('A-3\nsharjah: B-1', houses)).toEqual({ dubai: 'A-3', sharjah: 'B-1' });
  });
});

describe('projects (PRJ-02, PRJ-06)', () => {
  it('move one step at a time', () => {
    const p = projects.find((x) => x.status === 'planning') ?? projects[0];
    p.status = 'planning';
    expect(skipsStep('planning', 'testing')).toBe(true);
    expect(skipsStep('testing', 'execution')).toBe(false);
    expect(() => setProjectStatus(p.id, 'testing', 'emp-12')).toThrow('projects.blocked.skipStep');
  });

  it('pass the BOQ only within the waste allowed', () => {
    const p = { id: 'w', boqItems: [{ model: 'W-1', qty: 10 }] } as unknown as Parameters<typeof overBoq>[0];
    const lines = [{ model: 'W-1', qty: 11 }];
    expect(overBoq(p, lines, [])).toBe(true);
    expect(overBoq(p, lines, [], [], 10)).toBe(false);
  });
});

describe('sales (SAL-02, SAL-03, MKT-02)', () => {
  it('asks to start before payment only on a signed, unpaid contract, and management decide', () => {
    const c = contracts.find((x) => x.status === 'draft' || x.status === 'signaturePending') ?? contracts[0];
    c.status = 'draft';
    expect(() => requestStartException(c.id, 'Client travels', undefined, SALES)).toThrow(
      'contracts.exception.err.notNeeded'
    );
    c.startException = { status: 'pending', by: GM, at: '2026-12-01', reason: 'Client travels' };
    expect(() => decideStartException(c.id, true, 'Known client', SALES)).toThrow('common.noPermission');
    expect(() => decideStartException(c.id, true, 'Known client', GM)).toThrow('contracts.exception.err.own');
    decideStartException(c.id, true, 'Known client', CEO);
    expect(c.startException).toMatchObject({ status: 'approved', decidedBy: CEO });
  });

  it('asks Accounts for a credit note', () => {
    const open = ['sent', 'overdue', 'partial'];
    const inv = invoices.find(
      (i) =>
        open.includes(i.status) &&
        openBalance(i) > 100 &&
        !payments.some((p) => p.invoiceId === i.id && p.status === 'pending')
    )!;
    requestCreditNote({ id: inv.id, amount: 100, reason: 'Returned device' }, SALES);
    expect(() => requestCreditNote({ id: inv.id, amount: 50, reason: 'Again' }, SALES)).toThrow('finance.cn.requested');
    const request = inv.creditRequests![0];
    expect(() => answerCreditRequest({ id: inv.id, requestId: request.id, accept: false }, ACCOUNTANT)).toThrow(
      'validation.rejectReason'
    );
    answerCreditRequest({ id: inv.id, requestId: request.id, accept: true }, ACCOUNTANT);
    expect(request.status).toBe('issued');
    expect(inv.creditNotes?.find((x) => x.id === request.noteId)?.status).toBe('pendingApproval');
  });

  it('keeps who referred a lead and the link it came by', () => {
    const { lead } = captureLead({
      name: 'Referred client',
      contact: 'Referred client',
      phone: '+971 50 777 1234',
      email: 'referred@example.com',
      cityId: 'dubai',
      campaignId: 'MKT-002',
      systems: ['masonry'],
      projectType: 'fitout',
      value: 20_000,
      ownerId: SALES,
      referredBy: 'Partner',
      referralPercent: 5,
      utm: { source: 'google', medium: ' ' }
    });
    expect(lead).toMatchObject({ referredBy: 'Partner', referralPercent: 5, utm: { source: 'google' } });
    expect(lead.utm?.medium).toBeUndefined();
  });
});

describe('devices (STR-04)', () => {
  it('replaces a unit once and links both', () => {
    const old = devices.find((d) => !d.replacedBy)!;
    const next = replaceDevice({ serial: old.serial, newSerial: 'NEW-SER-1', reason: 'Faulty' }, 'emp-16');
    expect(next.replaces).toBe(old.serial);
    expect(old.replacedBy).toBe(next.serial);
    expect(() => replaceDevice({ serial: old.serial, newSerial: 'NEW-SER-2', reason: 'Faulty' }, 'emp-16')).toThrow(
      'svc.rules.deviceReplaced'
    );
  });
});
