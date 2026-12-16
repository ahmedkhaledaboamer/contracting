import { describe, expect, it } from 'vitest';
import { goodsReceipts, purchaseOrders, rfqs, supplierReturns } from '../../data/procurement';
import { payments } from '../../data/finance';
import { suppliers } from '../../data/suppliers';
import { procurementMock } from '../../mocks/operationsMock';
import type { Payment } from '../../types/backoffice';
import type { GoodsReceipt, PurchaseOrder, Rfq, SupplierReturn } from '../../types/operations';
import { demoProof, executePayment } from '../backoffice/engine';
import { addSupplier } from '../operations/engine';
import { decideSupplier, decideSupplierBank } from './engine';
import { supplierRatingBasis } from './supplierRating';
import {
  addSupplierAccount,
  addSupplierDocument,
  decideSupplierAccount,
  makeSupplierAccountPrimary,
  removeSupplierDocument,
  setSupplierPrice
} from './supplierRecords';

const PRESALES = 'emp-10';
const ACCOUNTANT = 'emp-13';
const OFFICER = 'emp-14';
const MANAGER = 'emp-46';
const ctx = (actorId: string) => ({ actorId }) as Parameters<typeof procurementMock.listSuppliers>[1];

describe('PRE-04 supplier approval, accounts and documents', () => {
  it('Pre-sales approves a material supplier before Purchasing; a service one is not theirs', () => {
    const base = { ...suppliers[0], trn: undefined, iban: undefined, bankName: undefined, swift: undefined };
    const material = addSupplier({ ...base, name: { en: 'Fx Material', ar: 'مواد' }, kind: 'material' }, OFFICER);
    expect(() => decideSupplier(material.id, true, '', MANAGER)).toThrow('proc.sup.err.technicalFirst');
    decideSupplier(material.id, true, 'Datasheets fit', PRESALES);
    expect(material.status).toBe('pending');
    expect(() => decideSupplier(material.id, true, '', PRESALES)).toThrow('proc.rules.alreadyDecided');
    expect(decideSupplier(material.id, true, '', MANAGER).status).toBe('active');

    const service = addSupplier({ ...base, name: { en: 'Fx Service', ar: 'خدمات' }, kind: 'service' }, OFFICER);
    expect(() => decideSupplier(service.id, true, '', PRESALES)).toThrow('common.forbiddenAction');
  });

  it('keeps more accounts, each verified by Accounts before it is paid, and documents', () => {
    const s = suppliers[1];
    expect(() => addSupplierAccount(s.id, { iban: 'AE12' }, OFFICER)).toThrow('proc.sup.err.iban');
    const account = addSupplierAccount(s.id, { bankName: 'Mashreq', iban: 'ae46 0260 0010 1555 8226 201' }, OFFICER)
      .bankAccounts![0];
    expect(account.iban).toBe('AE460260001015558226201');
    expect(() => addSupplierAccount(s.id, { iban: account.iban }, OFFICER)).toThrow('proc.sup.acct.err.same');
    expect(() => makeSupplierAccountPrimary(s.id, account.id, OFFICER)).toThrow('finance.pay.bankUnverified');
    expect(() => decideSupplierAccount(s.id, account.id, true, 'Called', OFFICER)).toThrow('common.forbiddenAction');
    decideSupplierAccount(s.id, account.id, true, 'Called the known number', ACCOUNTANT);
    makeSupplierAccountPrimary(s.id, account.id, OFFICER);
    expect(s).toMatchObject({ iban: account.iban, bankVerified: { note: 'Called the known number' } });

    const doc = addSupplierDocument(
      s.id,
      { kind: 'tradeLicense', name: 'Trade licence', expiresAt: '2027-06-30' },
      OFFICER
    ).documents![0];
    expect(doc).toMatchObject({ kind: 'tradeLicense', expiresAt: '2027-06-30', by: OFFICER });
    expect(removeSupplierDocument(s.id, doc.id).documents).toEqual([]);
  });

  it('transfers nothing to an IBAN never verified, also one from before verification', () => {
    const s = suppliers[2];
    Object.assign(s, { iban: 'AE070331234567890123456', bankVerified: undefined, bankChange: undefined });
    const payment: Payment = {
      id: 'fx-sr-1',
      code: 'PAY-FX-1',
      direction: 'out',
      supplierId: s.id,
      amount: 100,
      currency: 'AED',
      method: 'bank',
      reference: '',
      date: '2026-12-09',
      by: ACCOUNTANT,
      status: 'approved'
    };
    payments.push(payment);
    const pay = { id: payment.id, method: 'bank' as const, reference: 'TT-9', proof: demoProof('TT-9') };
    expect(() => executePayment(pay, ACCOUNTANT)).toThrow('finance.pay.bankUnverified');
    decideSupplierBank(s.id, true, 'Checked the bank letter', ACCOUNTANT);
    expect(executePayment(pay, ACCOUNTANT).status).toBe('recorded');
  });
});

describe('PRE-01 price list and rating', () => {
  it('keeps each price with the ones it replaced', () => {
    const s = suppliers[3];
    setSupplierPrice(s.id, { model: 'C5-UTP', price: 90, from: '2026-01-01' }, OFFICER);
    const list = setSupplierPrice(s.id, { model: 'c5-utp', price: 95.5 }, OFFICER).priceList!;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ price: 95.5, history: [{ price: 90, from: '2026-01-01' }] });
  });

  it('rates a supplier from on-time delivery, goods sent back and price', () => {
    // A supplier with no orders of its own yet.
    const b = suppliers.filter((s) => s.status === 'active')[0];
    const a = { ...b, id: 'fx-sup-rated', code: 'SUP-FX', rating: 3 };
    suppliers.push(a);
    const order = (id: string): PurchaseOrder =>
      ({
        id,
        supplierId: a.id,
        status: 'approved',
        delivery: 'delivered',
        eta: '2026-11-10T00:00:00.000Z',
        lines: [{ id: 'l1', model: 'C5-UTP', qty: 10, received: 10, unitPrice: 10 }]
      }) as unknown as PurchaseOrder;
    purchaseOrders.push(order('fx-po-1'), order('fx-po-2'));
    goodsReceipts.push(
      { id: 'fx-g1', poId: 'fx-po-1', date: '2026-11-09T08:00:00.000Z' } as GoodsReceipt,
      { id: 'fx-g2', poId: 'fx-po-2', date: '2026-11-12T08:00:00.000Z' } as GoodsReceipt
    );
    supplierReturns.push({ supplierId: a.id, status: 'approved', lines: [{ qty: 2 }] } as SupplierReturn);
    rfqs.push({
      id: 'fx-rfq',
      quotes: [
        { supplierId: a.id, price: 120 },
        { supplierId: b.id, price: 100 }
      ]
    } as Rfq);
    const basis = supplierRatingBasis(a, '2026-12-12');
    expect(basis).toEqual({ rating: 3.7, onTime: 50, rejects: 10, price: 83, orders: 2 });
    const listed = (procurementMock.listSuppliers(undefined, ctx(MANAGER)) as typeof suppliers).find(
      (s) => s.id === a.id
    );
    expect(listed).toMatchObject({ rating: 3.7, ratingBasis: { onTime: 50 } });
  });
});
