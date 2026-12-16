import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { clients } from '../../data/clients';
import { invoices } from '../../data/finance';
import { projects } from '../../data/projects';
import type { Invoice } from '../../types/backoffice';
import { createInvoice, requestTaxInvoice, unbilledTerms } from '../backoffice/engine';
import { invoiceCreditOf } from './invoiceCredit';
import { creditStatus, invoiceBlockOf, overrideCreditHold, setCreditHold, setCreditTerms } from './creditControl';

/** ACC-07: the same rules as the backend's CreditControlTest (a new invoice on hold or past the limit). */
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';

beforeAll(() => {
  seedCaseStudy();
});

describe('ACC-07: the credit limit with the invoice about to be raised', () => {
  it('adds the invoice to what is owed, whatever the automatic-hold setting', () => {
    const status = { reasons: [], creditLimit: 2000, exposure: 1000 };
    expect(invoiceBlockOf(status, 1000)).toEqual([]);
    expect(invoiceBlockOf(status, 1000.01)).toEqual(['overLimit']);
    expect(invoiceBlockOf({ ...status, creditLimit: null }, 1_000_000)).toEqual([]);
    expect(invoiceBlockOf({ ...status, reasons: ['manual'] }, 0)).toEqual(['manual']);
    expect(invoiceBlockOf({ ...status, reasons: ['overLimit'], exposure: 3000 }, 10)).toEqual(['overLimit']);
  });
});

describe('ACC-07: what the invoice screens show', () => {
  it('blocks the invoice until an override waits for it; nothing without a credit position', () => {
    const base = creditStatus({ id: 'cl-x', code: 'CUS-X', creditLimit: 1000 } as never, []);
    expect(invoiceCreditOf(base, 500)).toMatchObject({ reasons: [], blocked: false });
    expect(invoiceCreditOf(base, 1500)).toMatchObject({ reasons: ['overLimit'], blocked: true });
    const override = { reason: 'Valued customer', by: GM, at: '' };
    expect(invoiceCreditOf({ ...base, override }, 1500)).toMatchObject({ reasons: ['overLimit'], blocked: false });
    expect(invoiceCreditOf(undefined, 1_000_000)).toMatchObject({ reasons: [], blocked: false });
  });
});

describe('ACC-07: credit hold stops a new invoice unless the GM overrides it', () => {
  it('blocks a project invoice on hold or past the limit, and one override lets one invoice through', () => {
    const project = projects.find((p) => unbilledTerms(p).length > 0)!;
    const termIndex = unbilledTerms(project)[0];
    const clientId = project.clientId;
    const client = clients.find((c) => c.id === clientId)!;
    const bill = () => createInvoice({ projectId: project.id, termIndex, basis: 'amount', amount: 100 }, ACCOUNTANT);

    // On hold by hand: no invoice; the override lets one through and that invoice uses it up.
    setCreditHold(clientId, true, 'Cheque bounced twice', ACCOUNTANT);
    expect(bill).toThrow('finance.credit.invoiceOnHold');
    overrideCreditHold(clientId, 'Paid in advance this time', GM);
    const first = bill();
    expect(first.status).toBe('pendingApproval');
    expect(client.creditOverride).toBeUndefined();
    expect(bill).toThrow('finance.credit.invoiceOnHold');
    setCreditHold(clientId, false, 'Settled the account', ACCOUNTANT);

    // Not on hold (the automatic hold is off), but what it owes and this invoice would pass the limit.
    const exposure = creditStatus(client, invoices).exposure;
    expect(setCreditTerms(clientId, exposure + first.total - 0.01, null, ACCOUNTANT).onHold).toBe(false);
    expect(bill).toThrow('finance.credit.invoiceOverLimit');
    expect(() => overrideCreditHold(clientId, 'Valued customer', GM)).toThrow('finance.credit.notOnHold');
    expect(() => overrideCreditHold(clientId, 'Valued customer', GM, -1)).toThrow('finance.inv.amountRequired');
    expect(overrideCreditHold(clientId, 'Valued customer', GM, first.total).override?.reason).toBe('Valued customer');
    bill();
    expect(client.creditOverride).toBeUndefined();

    // Within the limit: no override needed.
    setCreditTerms(clientId, exposure + first.total, null, ACCOUNTANT);
    expect(bill().status).toBe('pendingApproval');
    setCreditTerms(clientId, null, null, ACCOUNTANT);
  });

  it('blocks the tax invoice of a proforma past the limit until the GM overrides it', () => {
    const clientId = invoices[0].clientId;
    const proforma = {
      ...invoices[0],
      id: 'inv-credit-proforma',
      code: 'PRF-CREDIT-1',
      status: 'proforma',
      paid: 0,
      total: 5250,
      projectId: undefined
    } as Invoice;
    invoices.unshift(proforma);
    setCreditTerms(clientId, 100, null, ACCOUNTANT);

    expect(() => requestTaxInvoice(proforma.id, ACCOUNTANT)).toThrow('finance.credit.invoiceOverLimit');
    expect(proforma.status).toBe('proforma');
    overrideCreditHold(clientId, 'Advance against a bank guarantee', GM, proforma.total);
    expect(requestTaxInvoice(proforma.id, ACCOUNTANT).status).toBe('pendingApproval');
    expect(clients.find((c) => c.id === clientId)!.creditOverride).toBeUndefined();
    setCreditTerms(clientId, null, null, ACCOUNTANT);
  });
});
