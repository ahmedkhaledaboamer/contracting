import { describe, expect, it } from 'vitest';
import { paymentFiles, payments } from '../data/finance';
import { suppliers } from '../data/suppliers';
import type { Payment } from '../types/backoffice';
import { createPaymentFile } from './paymentFileMock';

const approved = (id: string, supplierId: string): Payment => ({
  id,
  code: id.toUpperCase(),
  direction: 'out',
  supplierId,
  amount: 1500,
  currency: 'AED',
  method: 'bank',
  reference: '',
  date: '2026-12-09',
  by: 'u-acc',
  status: 'approved'
});

describe('bank payment file mock (INT-03)', () => {
  it('exports ready payments once and refuses the rest', () => {
    const supplier = suppliers[0];
    supplier.iban = 'AE460260001015558226201';
    // PRE-04: only a verified IBAN is paid.
    supplier.bankVerified = { by: 'emp-13', at: '2026-12-01', note: 'Called them' };
    const other = suppliers[1];
    other.iban = undefined;
    payments.push(approved('pf-t1', supplier.id), approved('pf-t2', other.id));

    // A supplier without an IBAN keeps the whole file from being made.
    expect(() => createPaymentFile(['pf-t1', 'pf-t2'], 'u-acc')).toThrow('finance.pf.notReady');
    expect(paymentFiles).toHaveLength(0);

    const { file, xml } = createPaymentFile(['pf-t1'], 'u-acc');
    expect(file).toMatchObject({ code: 'PF-0001', count: 1, total: 1500, paymentIds: ['pf-t1'] });
    expect(xml).toContain('<IBAN>AE460260001015558226201</IBAN>');
    expect(payments.find((p) => p.id === 'pf-t1')?.paymentFileId).toBe(file.id);
    expect(() => createPaymentFile(['pf-t1'], 'u-acc')).toThrow('finance.pf.alreadyInFile');
  });
});
