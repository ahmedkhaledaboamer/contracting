import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { bills, invoices } from '../../data/finance';
import type { Bill, Invoice } from '../../types/backoffice';
import { addPetty, decideInvoice, decidePayment, decidePetty, requestBillPayment } from '../backoffice/engine';
import { scopeRows, targetsInScope } from '../../mocks/rowScope';
import { projects, techTasks } from '../../data/projects';
import { mayCall } from '../../lib/accessPolicy';

/**
 * Maker-checker and least privilege (ERP development requirements: approvals, security, roles). The backend ports
 * these rules (Finance MakerCheckerTest, Projects AssignedScopeTest).
 */
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const CEO = 'emp-1';
let serial = 0;

beforeAll(() => {
  seedCaseStudy();
});

function testBill(): Bill {
  serial += 1;
  const bill: Bill = {
    id: `bill-mc-${serial}`,
    code: `AP-MC-${serial}`,
    poId: '',
    poCode: '',
    supplierId: 'sup-1',
    projectId: '',
    currency: 'AED',
    amount: 5_000,
    paid: 0,
    issueDate: '2026-10-01T00:00:00.000Z',
    dueDate: '2026-10-31T00:00:00.000Z',
    status: 'open'
  };
  bills.unshift(bill);
  return bill;
}

function draftInvoice(createdBy: string): Invoice {
  serial += 1;
  const invoice: Invoice = {
    ...invoices[0],
    id: `inv-mc-${serial}`,
    code: `INV-MC-${serial}`,
    status: 'pendingApproval',
    paid: 0,
    creditNotes: undefined,
    createdBy
  };
  invoices.unshift(invoice);
  return invoice;
}

describe('maker-checker', () => {
  it('whoever requests a supplier payment cannot approve it', () => {
    const pay = requestBillPayment(testBill().id, 5_000, 'bank', 'Q1', GM);
    expect(() => decidePayment(pay.id, true, GM)).toThrow('finance.blocked.ownRequest');
    expect(pay.status).toBe('pendingApproval');
    expect(decidePayment(pay.id, true, CEO).status).toBe('approved');
  });

  it('nobody approves their own petty cash claim', () => {
    const claim = addPetty({
      employeeId: ACCOUNTANT,
      category: { en: 'Fuel', ar: 'وقود' },
      description: { en: 'Site trip', ar: 'زيارة موقع' },
      amount: 120
    });
    expect(() => decidePetty(claim.id, true, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    expect(decidePetty(claim.id, true, GM).status).toBe('approved');
  });

  it('the maker of a draft invoice cannot approve it; the decision records who decided', () => {
    const invoice = draftInvoice(ACCOUNTANT);
    expect(() => decideInvoice(invoice.id, true, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    const sent = decideInvoice(invoice.id, true, GM);
    expect([sent.status, sent.decidedBy]).toEqual(['sent', GM]);
  });
});

describe('least privilege', () => {
  it('payroll runs are for HR and Accounts only', () => {
    expect(mayCall('hrManager', 'finance', 'listPayroll', true)).toBe(true);
    expect(mayCall('accountant', 'finance', 'listPayroll', true)).toBe(true);
    expect(mayCall('salesEngineer', 'finance', 'listPayroll', true)).toBe(false);
    expect(mayCall('technician', 'finance', 'listPayroll', true)).toBe(false);
  });

  it('a Project Manager sees only the projects he manages', () => {
    const pm = { role: 'projectManager' as const, userId: 'emp-12' };
    const others = [{ ...projects[0], id: 'prj-mc-other', pmId: 'emp-99' }, ...projects];
    const seen = scopeRows('projects', 'list', pm, others);
    expect(seen.every((p) => p.pmId === 'emp-12')).toBe(true);
    expect(seen.some((p) => p.id === 'prj-mc-other')).toBe(false);
    expect(scopeRows('projects', 'list', { role: 'gm', userId: GM }, others)).toHaveLength(others.length);
  });

  it('a Technician sees and moves only his own site tasks', () => {
    const technician = { role: 'technician' as const, userId: 'emp-24' };
    const seen = scopeRows('technical', 'listTasks', technician, techTasks);
    expect(seen.every((t) => t.assigneeId === 'emp-24')).toBe(true);
    const other = techTasks.find((t) => t.assigneeId !== 'emp-24');
    if (other) expect(targetsInScope('technical', 'moveTask', technician, { id: other.id }, 'emp-24')).toBe(false);
  });
});
