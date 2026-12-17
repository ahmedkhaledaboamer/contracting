import { describe, expect, it } from 'vitest';
import { payments } from '../../data/finance';
import { suppliers } from '../../data/suppliers';
import type { Payment } from '../../types/backoffice';
import { demoProof, executePayment } from '../backoffice/engine';
import { addSupplier } from '../operations/engine';
import { decideSupplierBank, updateSupplier } from './engine';

const OLD = 'AE460260001015558226201';
const NEW = 'AE070331234567890123456';
const OFFICER = 'emp-14';
const ACCOUNTANT = 'emp-13';

describe('supplier bank details (PRE-04)', () => {
  it('new details wait for someone else, and no transfer goes out meanwhile', () => {
    const supplier = suppliers[0];
    supplier.iban = OLD;
    // Saving other details changes nothing about the bank.
    updateSupplier(supplier.id, { ...supplier, phone: '+971 4 111 2222' }, OFFICER);
    expect(supplier.bankChange).toBeUndefined();

    updateSupplier(supplier.id, { ...supplier, iban: NEW }, OFFICER);
    expect(supplier.iban).toBe(OLD);
    expect(supplier.bankChange).toMatchObject({ iban: NEW, by: OFFICER });

    const payment: Payment = {
      id: 'sb-1',
      code: 'PAY-SB-1',
      direction: 'out',
      supplierId: supplier.id,
      amount: 100,
      currency: 'AED',
      method: 'bank',
      reference: '',
      date: '2026-12-09',
      by: ACCOUNTANT,
      status: 'approved'
    };
    payments.push(payment);
    const pay = {
      id: payment.id,
      method: 'bank' as const,
      reference: 'TT-1',
      proof: demoProof('TT-1')
    };
    expect(() => executePayment(pay, ACCOUNTANT)).toThrow('finance.pay.bankPending');

    expect(() => decideSupplierBank(supplier.id, true, 'Called them', OFFICER)).toThrow('proc.sup.bank.err.own');
    decideSupplierBank(supplier.id, true, 'Called them on the known number', ACCOUNTANT);
    expect(supplier).toMatchObject({ iban: NEW, bankVerified: { by: ACCOUNTANT } });
    expect(supplier.bankChange).toBeUndefined();
    expect(executePayment(pay, ACCOUNTANT).status).toBe('recorded');
  });

  it('refused details leave the account on record, and a new supplier has none until verified', () => {
    const supplier = suppliers[0];
    supplier.iban = OLD;
    updateSupplier(supplier.id, { ...supplier, iban: NEW }, OFFICER);
    decideSupplierBank(supplier.id, false, 'They denied it', ACCOUNTANT);
    expect(supplier.iban).toBe(OLD);

    const name = { en: 'New supplier', ar: 'مورد جديد' };
    const added = addSupplier(
      { ...supplier, name, trn: undefined, bankName: undefined, swift: undefined, iban: NEW },
      OFFICER
    );
    expect(added.iban).toBeUndefined();
    expect(added.bankChange?.iban).toBe(NEW);
  });
});
