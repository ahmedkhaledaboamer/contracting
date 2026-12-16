import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { accountingMock } from '../../mocks/accountingMock';
import { MockHttpError } from '../../mocks/createHandlers';
import { exchangeRates } from '../../data/finance';
import { journalEntries } from '../../data/accounting';
import { suppliers } from '../../data/suppliers';
import { createBill, decidePayment, demoProof, executePayment, requestBillPayment } from '../backoffice/engine';
import { accountByKey, syncLedger } from '../accounting/engine';
import { clearedAed, fxDifference, rateOn, rateProblems, requireRate, toAed, type ExchangeRate } from './fx';

/**
 * NFR-02: AED base currency, multi-currency for foreign suppliers and exchange-rate history. The backend ports these
 * rules (Finance ForeignCurrencyTest).
 */
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const SALES_MANAGER = 'emp-3';

const rates: ExchangeRate[] = [
  { id: 'a', currency: 'EUR', rate: 3.96, effectiveDate: '2026-01-01', createdBy: 'system' },
  { id: 'b', currency: 'EUR', rate: 4.05, effectiveDate: '2026-07-01', createdBy: 'system' },
  { id: 'c', currency: 'USD', rate: 3.6725, effectiveDate: '1997-11-01', createdBy: 'system' }
];

describe('NFR-02: the exchange-rate history', () => {
  it('uses the newest rate effective on the business day', () => {
    expect(rateOn(rates, 'EUR', '2026-06-30')).toBe(3.96);
    expect(rateOn(rates, 'EUR', '2026-07-01')).toBe(4.05);
    // 01:00 in Dubai on 1 July is still 30 June in UTC.
    expect(rateOn(rates, 'EUR', '2026-06-30T21:00:00Z')).toBe(4.05);
    expect(rateOn(rates, 'EUR', '2026-06-30T19:00:00Z')).toBe(3.96);
    expect(rateOn(rates, 'AED', '2026-07-01')).toBe(1);
    expect(rateOn(rates, 'GBP', '2026-07-01')).toBeUndefined();
    expect(() => requireRate(rates, 'EUR', '2025-12-31')).toThrow('finance.fx.noRate');
  });

  it('refuses a bad rate, a future date and a second rate on the same day', () => {
    const today = '2026-12-09';
    expect(rateProblems({ currency: 'EUR', rate: 4.1, effectiveDate: '2026-12-01' }, rates, today)).toEqual([]);
    expect(rateProblems({ currency: 'EUR', rate: 0, effectiveDate: '2026-12-01' }, rates, today)).toEqual([
      'finance.fx.invalidRate'
    ]);
    expect(rateProblems({ currency: 'EUR', rate: 4, effectiveDate: '2026-12-10' }, rates, today)).toEqual([
      'finance.fx.futureDate'
    ]);
    expect(rateProblems({ currency: 'EUR', rate: 4, effectiveDate: '2026-07-01' }, rates, today)).toEqual([
      'finance.fx.duplicate'
    ]);
  });

  it('clears a bill at its booked rate, the last payment clearing what is left', () => {
    const bill = {
      amount: toAed(1000, 4.05),
      paid: 0,
      fx: { currency: 'EUR' as const, rate: 4.05, amount: 1000, paid: 0 }
    };
    expect(clearedAed(bill, 333.33)).toBe(1349.99);
    const after = { amount: bill.amount, paid: 1349.99, fx: { ...bill.fx, paid: 333.33 } };
    expect(clearedAed(after, 666.67)).toBe(2700.01);
    expect(fxDifference(toAed(666.67, 4.1), 2700.01)).toBe(33.34);
  });
});

describe('NFR-02: a foreign supplier is billed and paid in its currency', () => {
  const eurSupplier = () => suppliers.find((s) => s.currency === 'EUR')?.id ?? '';

  beforeAll(() => {
    seedCaseStudy();
  });
  afterEach(() => vi.useRealTimers());

  it('books the bill in AED at the rate of its date and posts the exchange difference when paid', () => {
    exchangeRates.push({
      id: 'fx-test-eur',
      currency: 'EUR',
      rate: 4.1,
      effectiveDate: '2026-11-15',
      createdBy: 'system'
    });
    const bill = createBill({
      supplierId: eurSupplier(),
      projectId: '',
      reference: 'DE-INV-1',
      amount: 1000,
      issueDate: '2026-11-10',
      dueDays: 30,
      vatTreatment: 'outOfScope'
    });
    expect(bill.fx).toEqual({ currency: 'EUR', rate: 4.05, amount: 1000, paid: 0 });
    expect(bill.amount).toBe(4050);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T08:00:00Z'));
    // Entered in euros and never more than what is due in euros.
    const pay = requestBillPayment(bill.id, 5000, 'bank', 'SWIFT-FX', ACCOUNTANT);
    expect(pay.fx).toMatchObject({ currency: 'EUR', amount: 1000, rate: 4.1 });
    expect(pay.amount).toBe(4100);
    expect(() => requestBillPayment(bill.id, 1, 'bank', 'SWIFT-FX2', ACCOUNTANT)).toThrow('finance.pay.nothingDue');

    decidePayment(pay.id, true, GM);
    executePayment({ id: pay.id, method: 'bank', reference: 'SWIFT-FX', proof: demoProof('SWIFT-FX') }, ACCOUNTANT);
    expect(pay.fx?.cleared).toBe(4050);
    expect(bill).toMatchObject({ paid: 4050, status: 'paid', fx: { paid: 1000 } });

    syncLedger();
    const entry = journalEntries.find((e) => e.sourceKey === `supplierPayment:${pay.id}`);
    const line = (key: Parameters<typeof accountByKey>[0]) =>
      entry?.lines.find((l) => l.accountId === accountByKey(key).id);
    expect(line('payables')).toMatchObject({ debit: 4050 });
    expect(line('bank')).toMatchObject({ credit: 4100 });
    expect(line('fxDifferences')).toMatchObject({ debit: 50 });
  });

  it('refuses a foreign bill dated before any rate of its currency', () => {
    expect(() =>
      createBill({
        supplierId: eurSupplier(),
        projectId: '',
        reference: 'DE-INV-OLD',
        amount: 100,
        issueDate: '2025-06-01',
        dueDays: 30,
        vatTreatment: 'outOfScope'
      })
    ).toThrow('finance.fx.noRate');
  });

  it('lets Accounts and the GM record a rate, never twice on one day', () => {
    const input = { currency: 'GBP' as const, rate: 4.71, effectiveDate: '2026-11-01', source: 'Bank' };
    expect(accountingMock.addExchangeRate(input, { actorId: ACCOUNTANT })).toMatchObject({
      currency: 'GBP',
      rate: 4.71,
      createdBy: ACCOUNTANT
    });
    expect(() => accountingMock.addExchangeRate(input, { actorId: GM })).toThrow(MockHttpError);
    expect(() =>
      accountingMock.addExchangeRate({ ...input, effectiveDate: '2026-11-02' }, { actorId: SALES_MANAGER })
    ).toThrow('acct.err.forbidden');
    const listed = accountingMock.listExchangeRates({ currency: 'GBP' }, { actorId: GM }) as ExchangeRate[];
    expect(listed[0]).toMatchObject({ effectiveDate: '2026-11-01', rate: 4.71 });
  });
});
