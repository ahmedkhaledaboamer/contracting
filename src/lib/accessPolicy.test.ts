import { describe, expect, it } from 'vitest';
import matrixDoc from '../../docs/permissions-matrix.md?raw';
import type { Endpoint } from './api/contract';
import { EXTERNAL_ROLES, mayCall, readPolicy, renderPermissionsMatrix, writePolicy } from './accessPolicy';
import { roles } from './permissions';
import type { RoleId } from '../types/domain';
import { salesContract } from '../features/sales/repository';
import { presalesContract } from '../features/presales/repository';
import { marketingContract } from '../features/marketing/repository';
import { clientsContract } from '../features/clients/repository';
import { workflowContract } from '../features/workflow/repository';
import { projectsContract } from '../features/projects/repository';
import { technicalContract } from '../features/technical/repository';
import { procurementContract } from '../features/procurement/repository';
import { storeContract } from '../features/store/repository';
import { financeContract } from '../features/finance/repository';
import { accountingContract } from '../features/accounting/repository';
import { hrContract } from '../features/hr/repository';
import { serviceContract } from '../features/service/repository';
import { insightsContract } from '../features/insights/repository';
import { workspaceContract } from '../features/workspace/repository';
import { aiContract } from '../features/ai/repository';
import { securityContract } from '../features/security/repository';
import { migrationContract } from '../features/migration/repository';
import { siteContract } from '../features/site/repository';
import { contractingContract } from '../features/contracting/repository';

const contracts: Record<string, object> = {
  sales: salesContract,
  presales: presalesContract,
  marketing: marketingContract,
  clients: clientsContract,
  workflow: workflowContract,
  projects: projectsContract,
  technical: technicalContract,
  procurement: procurementContract,
  store: storeContract,
  finance: financeContract,
  accounting: accountingContract,
  hr: hrContract,
  service: serviceContract,
  insights: insightsContract,
  workspace: workspaceContract,
  ai: aiContract,
  security: securityContract,
  migration: migrationContract,
  site: siteContract,
  contracting: contractingContract
};

const ops = (domain: string, reads: boolean) =>
  Object.entries(contracts[domain]).flatMap(([name, endpoint]) =>
    ((endpoint as Endpoint<unknown, unknown>).method === 'GET') === reads ? [name] : []
  );

describe('access policy', () => {
  it('has a rule for every write endpoint', () => {
    const missing = Object.keys(contracts).flatMap((domain) =>
      ops(domain, false).filter((op) => !(op in (writePolicy as Record<string, object>)[domain]))
    );
    expect(missing).toEqual([]);
  });

  it('has a rule for every read endpoint (ROL-03: nothing is open by mistake)', () => {
    const missing = Object.keys(contracts).flatMap((domain) =>
      ops(domain, true).filter((op) => !(op in ((readPolicy as Record<string, object>)[domain] ?? {})))
    );
    expect(missing.sort()).toEqual([]);
  });

  it('only lists endpoints that exist', () => {
    const stale = [
      ...Object.entries(writePolicy).flatMap(([domain, rules]) =>
        Object.keys(rules)
          .filter((op) => !ops(domain, false).includes(op))
          .map((op) => `${domain}.${op}`)
      ),
      ...Object.entries(readPolicy).flatMap(([domain, rules]) =>
        Object.keys(rules)
          .filter((op) => !ops(domain, true).includes(op))
          .map((op) => `${domain}.${op}`)
      )
    ];
    expect(stale).toEqual([]);
  });

  it('applies segregation of duties at the role level', () => {
    expect(mayCall('procurementOfficer', 'procurement', 'decidePurchaseRequests', false)).toBe(false);
    expect(mayCall('procurementManager', 'procurement', 'decidePurchaseRequests', false)).toBe(true);
    expect(mayCall('technician', 'service', 'assignTicket', false)).toBe(false);
    expect(mayCall('maintenanceEngineer', 'service', 'assignTicket', false)).toBe(false);
    expect(mayCall('maintenanceManager', 'service', 'assignTicket', false)).toBe(true);
    expect(mayCall('salesEngineer', 'sales', 'assignLeads', false)).toBe(false);
    expect(mayCall('accountant', 'finance', 'decidePayments', false)).toBe(false);
    expect(mayCall('gm', 'finance', 'decidePayments', false)).toBe(true);
  });

  it('separates ordering from the store: the Storekeeper receives, issues and counts but never orders (§10)', () => {
    for (const op of ['receive', 'allocate', 'stockOut', 'returnToStock', 'transfer', 'requestAdjustment']) {
      expect(mayCall('storekeeper', 'store', op, false)).toBe(true);
      expect(mayCall('procurementOfficer', 'store', op, false)).toBe(false);
    }
    expect(mayCall('storekeeper', 'store', 'listInventory', true)).toBe(true);
    expect(mayCall('storekeeper', 'store', 'decideAdjustment', false)).toBe(false);
    expect(mayCall('storekeeper', 'procurement', 'createPurchaseRequest', false)).toBe(false);
    expect(mayCall('storekeeper', 'procurement', 'awardRfq', false)).toBe(false);
    expect(mayCall('storekeeper', 'procurement', 'decidePurchaseOrders', false)).toBe(false);
  });

  it('keeps HR documents and stock balances with their owners', () => {
    expect(mayCall('accountant', 'hr', 'listDocuments', true)).toBe(false);
    expect(mayCall('gm', 'hr', 'listDocuments', true)).toBe(false);
    expect(mayCall('hrManager', 'hr', 'listDocuments', true)).toBe(true);
    expect(mayCall('technicalEngineer', 'store', 'listInventory', true)).toBe(false);
    expect(mayCall('technicalManager', 'store', 'listInventory', true)).toBe(false);
    // Proposal p.13: only Procurement sees stock balances; Accounts sees cost in the books, PM sees shortages.
    expect(mayCall('accountant', 'store', 'listInventory', true)).toBe(false);
    expect(mayCall('projectManager', 'store', 'listInventory', true)).toBe(false);
    expect(mayCall('procurementOfficer', 'store', 'listInventory', true)).toBe(true);
  });

  it('refuses an endpoint it does not know', () => {
    expect(mayCall('ceo', 'sales', 'noSuchWrite', false)).toBe(false);
    expect(mayCall('ceo', 'sales', 'noSuchRead', true)).toBe(false);
  });

  it('closes each department to the roles that do not work in it (ROL-03)', () => {
    const closed: [RoleId, string, string][] = [
      ['technician', 'sales', 'listLeads'],
      ['technician', 'finance', 'listInvoices'],
      ['storekeeper', 'sales', 'listQuotations'],
      ['storekeeper', 'procurement', 'listRfqs'],
      ['hrManager', 'clients', 'list'],
      ['hrManager', 'projects', 'list'],
      ['systemAdmin', 'sales', 'listContracts'],
      ['systemAdmin', 'store', 'listInventory'],
      ['marketingManager', 'finance', 'listPayments'],
      ['salesEngineer', 'accounting', 'balanceSheet'],
      ['salesEngineer', 'procurement', 'listSuppliers'],
      ['projectManager', 'finance', 'listBills'],
      ['projectManager', 'accounting', 'listEntries'],
      ['accountant', 'hr', 'listCandidates'],
      ['maintenanceEngineer', 'presales', 'listBoqs'],
      ['technicalEngineer', 'store', 'listCostPostings'],
      ['customerServiceAgent', 'insights', 'figures']
    ];
    for (const [role, domain, op] of closed) expect(mayCall(role, domain, op, true), `${role} ${op}`).toBe(false);
    // Staff only: the external auditor reads the books and nothing else (ROL-02).
    for (const role of roles.filter((r) => !EXTERNAL_ROLES.includes(r.id)))
      expect(mayCall(role.id, 'hr', 'listEmployees', true)).toBe(true);
  });

  it('keeps docs/permissions-matrix.md in step with the map (run npm run docs:permissions)', () => {
    expect(matrixDoc.trim()).toBe(renderPermissionsMatrix().trim());
  });
});
