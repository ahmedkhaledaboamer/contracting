import { afterEach, describe, expect, it } from 'vitest';
import type { Client, DeptId, Employee, RoleId } from '../types/domain';
import type { CalendarEntry } from '../types/records';
import { mayCall, renderPermissionsMatrix, rowScopePolicy } from '../lib/accessPolicy';
import { salesContract } from '../features/sales/repository';
import { presalesContract } from '../features/presales/repository';
import { clientsContract } from '../features/clients/repository';
import { workflowContract } from '../features/workflow/repository';
import { insightsContract } from '../features/insights/repository';
import { projectsContract } from '../features/projects/repository';
import { technicalContract } from '../features/technical/repository';
import { procurementContract } from '../features/procurement/repository';
import { financeContract } from '../features/finance/repository';
import { hrContract } from '../features/hr/repository';
import { serviceContract } from '../features/service/repository';
import { boqs, leads, quotations } from '../data/chain';
import { clientById } from '../data/clients';
import { invoices, payments } from '../data/finance';
import { projects } from '../data/projects';
import { purchaseOrders } from '../data/procurement';
import { suppliers } from '../data/suppliers';
import { companyFigures } from '../features/backoffice/metrics';
import { roles } from '../lib/permissions';
import { boqTotals } from '../utils/boq';
import { deals } from '../data/deals';
import { leaveRequests, profiles } from '../data/hr';
import { campaignRecords } from '../data/marketing';
import { clientsMock, marketingMock, salesMock } from './salesMock';
import { mayAccess } from './createHandlers';
import { rowScopes, scopeRows, type Viewer } from './rowScope';
import { adsProviders } from './adsMock';

const ctx = (actorId: string) => ({ actorId });
const engineer: Viewer = { role: 'salesEngineer', userId: 'emp-4' };
const manager: Viewer = { role: 'salesManager', userId: 'emp-3' };
const ceo: Viewer = { role: 'ceo', userId: 'emp-1' };
const marketing: Viewer = { role: 'marketingManager', userId: 'emp-9' };

const list = <T>(
  op: 'listLeads' | 'listDeals' | 'listQuotations' | 'listContracts' | 'listFollowUps',
  viewer: Viewer
) => scopeRows('sales', op, viewer, salesMock[op](undefined as never, ctx(viewer.userId)) as T[]);

describe('row-level scope: sales data', () => {
  const moved = profiles.find((p) => p.employeeId === 'emp-8');
  const original = moved?.managerId;
  afterEach(() => {
    if (moved) moved.managerId = original;
  });

  it('declares a resolver for every scoped endpoint, and only for endpoints that exist', () => {
    const contracts: Record<string, object> = {
      sales: salesContract,
      presales: presalesContract,
      clients: clientsContract,
      workflow: workflowContract,
      insights: insightsContract,
      projects: projectsContract,
      technical: technicalContract,
      procurement: procurementContract,
      finance: financeContract,
      hr: hrContract,
      service: serviceContract
    };
    const declared = Object.entries(rowScopePolicy).flatMap(([d, ops]) => Object.keys(ops).map((op) => `${d}.${op}`));
    const resolved = Object.entries(rowScopes).flatMap(([d, ops]) => Object.keys(ops).map((op) => `${d}.${op}`));
    expect(resolved.sort()).toEqual(declared.sort());
    expect(declared.filter((key) => !(key.split('.')[1] in contracts[key.split('.')[0]]))).toEqual([]);
    expect(renderPermissionsMatrix()).toContain('## Row-level scope');
  });

  it('gives a Sales Engineer only his own leads, deals, quotations, contracts, follow-ups, clients and target', () => {
    for (const op of ['listLeads', 'listDeals', 'listQuotations', 'listContracts', 'listFollowUps'] as const) {
      const rows = list<{ ownerId: string }>(op, engineer);
      expect(rows.length, op).toBeGreaterThan(0);
      expect(
        rows.every((r) => r.ownerId === 'emp-4'),
        op
      ).toBe(true);
    }
    expect(list('listDeals', engineer).length).toBeLessThan(deals.length);
    const clients = scopeRows(
      'clients',
      'list',
      engineer,
      clientsMock.list(undefined as never, ctx('emp-4')) as Client[]
    );
    expect(clients.every((c) => c.ownerId === 'emp-4')).toBe(true);
    const team = scopeRows(
      'sales',
      'listTeam',
      engineer,
      salesMock.listTeam(undefined as never, ctx('emp-4')) as Employee[]
    );
    expect(team.map((e) => e.id)).toEqual(['emp-4']);
  });

  it('gives a Sales Manager his team only (the staff whose HR profile reports to him)', () => {
    expect(list('listDeals', manager)).toHaveLength(deals.length);
    if (moved) moved.managerId = 'emp-2'; // emp-8 moves to another team
    const rows = list<{ ownerId: string }>('listDeals', manager);
    expect(rows.some((d) => d.ownerId === 'emp-8')).toBe(false);
    expect(rows.some((d) => d.ownerId === 'emp-5')).toBe(true);
    const outside = quotations.find((q) => q.ownerId === 'emp-8');
    expect(outside).toBeDefined();
    expect(mayAccess('sales', 'updateDiscount', false, manager, { id: outside?.id, value: 5 })).toBe(false);
  });

  it('lets CEO and GM see every row', () => {
    expect(list('listLeads', ceo)).toHaveLength(leads.length);
    expect(list('listQuotations', { role: 'gm', userId: 'emp-2' })).toHaveLength(quotations.length);
  });

  it('answers 403 for a write or single read on a record outside the caller scope', () => {
    const others = deals.find((d) => d.ownerId !== 'emp-4');
    const own = deals.find((d) => d.ownerId === 'emp-4');
    expect(mayAccess('sales', 'moveDeal', false, engineer, { id: others?.id, stage: 'won' })).toBe(false);
    expect(mayAccess('sales', 'moveDeal', false, engineer, { id: own?.id, stage: 'won' })).toBe(true);
    const otherQuote = quotations.find((q) => q.ownerId !== 'emp-4');
    expect(mayAccess('sales', 'updateDiscount', false, engineer, { id: otherQuote?.id, value: 3 })).toBe(false);
    const otherClient = deals.find((d) => d.ownerId !== 'emp-4')?.clientId;
    expect(mayAccess('clients', 'get360', true, engineer, { id: otherClient })).toBe(false);
    expect(mayAccess('sales', 'createLead', false, engineer, { ownerId: 'emp-5' })).toBe(false);
    // Endpoint rule first: an engineer never assigns leads, whatever the record.
    expect(mayCall('salesEngineer', 'sales', 'assignLeads', false)).toBe(false);
    expect(mayAccess('sales', 'moveDeal', false, ceo, { id: others?.id, stage: 'won' })).toBe(true);
  });

  it('gives Marketing the leads it entered and the inbound queue, but no deals', () => {
    const before = leads.length;
    salesMock.createLead(
      {
        name: 'Scope Test Villa',
        contact: 'Owner',
        phone: '+971 50 000 7788',
        email: 'scope@example.com',
        cityId: leads[0].cityId,
        systems: ['concrete'],
        projectType: 'construction',
        value: 50_000,
        ownerId: 'emp-5',
        campaignId: 'MKT-001',
        clientType: 'individual'
      },
      ctx('emp-9')
    );
    expect(leads.length).toBe(before + 1);
    const visible = list<{ ownerId: string; createdBy?: string; status: string }>('listLeads', marketing);
    expect(visible.some((l) => l.createdBy === 'emp-9')).toBe(true);
    expect(visible.every((l) => l.createdBy === 'emp-9' || l.status === 'new')).toBe(true);
    expect(list('listDeals', marketing)).toEqual([]);
    // Marketing cannot pick the engineer (proposal p.8): the lead waits, unassigned, for the Sales Manager.
    expect(leads[0].ownerId).toBe('');
    expect(leads[0].status).toBe('new');
    expect(
      list<{ id: string }>('listLeads', { role: 'salesEngineer', userId: 'emp-5' }).some((l) => l.id === leads[0].id)
    ).toBe(false);
    expect(list<{ id: string }>('listLeads', engineer).some((l) => l.id === leads[0].id)).toBe(false);
    expect(
      list<{ id: string }>('listLeads', { role: 'salesManager', userId: 'emp-3' }).some((l) => l.id === leads[0].id)
    ).toBe(true);
  });
});

describe('ads integrations (campaign metrics only)', () => {
  const period = { from: '2026-10-01', to: '2026-10-31' };

  it('needs a connected account with access permission', async () => {
    await expect(
      marketingMock.syncCampaignMetrics({ id: 'MKT-001', provider: 'googleAds', ...period }, ctx('emp-9'))
    ).rejects.toThrow('integrations.errors.notConnected');
    const denied = await marketingMock.testAdsIntegration(
      { provider: 'googleAds', accountId: '123-456-0000' },
      ctx('emp-9')
    );
    expect(denied).toMatchObject({ status: 'failed', error: 'integrations.errors.noPermission' });
    const malformed = await marketingMock.testAdsIntegration({ provider: 'meta', accountId: '12345' }, ctx('emp-9'));
    expect(malformed.error).toBe('integrations.errors.accountFormat');
    await expect(
      marketingMock.syncCampaignMetrics({ id: 'MKT-001', provider: 'googleAnalytics', ...period }, ctx('emp-9'))
    ).rejects.toThrow('integrations.errors.noSpend');
  });

  it('fills spend, impressions and clicks with their source and never creates leads', async () => {
    const leadCount = leads.length;
    const dealCount = deals.length;
    const connected = await marketingMock.testAdsIntegration(
      { provider: 'meta', accountId: 'act_1234567890' },
      ctx('emp-9')
    );
    expect(connected.status).toBe('connected');
    const metrics = await marketingMock.syncCampaignMetrics(
      { id: 'MKT-008', provider: 'meta', ...period },
      ctx('emp-9')
    );
    const record = campaignRecords.find((r) => r.id === 'MKT-008');
    expect(record).toMatchObject({
      spent: metrics.spent,
      impressions: metrics.impressions,
      clicks: metrics.clicks,
      metricsSource: 'meta',
      metricsSyncedAt: metrics.fetchedAt
    });
    expect(metrics.clicks).toBeLessThanOrEqual(metrics.impressions);
    expect(record?.spent).toBeLessThanOrEqual(record?.budget ?? 0);
    expect(adsProviders.meta.status().lastSyncAt).toBe(metrics.fetchedAt);
    expect(leads.length).toBe(leadCount);
    expect(deals.length).toBe(dealCount);

    marketingMock.updateCampaignMetrics({ id: 'MKT-008', spent: 10, impressions: 100, clicks: 5 }, ctx('emp-9'));
    expect(record?.metricsSource).toBe('manual');
  });

  it('lets Marketing Manager and System Admin configure; CEO and GM only view', () => {
    for (const op of ['testAdsIntegration', 'disconnectAdsIntegration', 'syncCampaignMetrics']) {
      expect(mayCall('marketingManager', 'marketing', op, false)).toBe(true);
      expect(mayCall('systemAdmin', 'marketing', op, false)).toBe(true);
      expect(mayCall('ceo', 'marketing', op, false)).toBe(false);
      expect(mayCall('salesManager', 'marketing', op, false)).toBe(false);
    }
    expect(mayCall('gm', 'marketing', 'listAdsIntegrations', true)).toBe(true);
    expect(mayCall('salesEngineer', 'marketing', 'listAdsIntegrations', true)).toBe(false);
  });
});

describe('row-level scope: what each role gets of a record (ROL-03, T-09)', () => {
  const as = (role: RoleId): Viewer => ({ role, userId: roles.find((r) => r.id === role)?.userId ?? '' });
  const read = <T>(domain: string, op: string, role: RoleId, rows: T[]) => scopeRows(domain, op, as(role), rows);

  it('keeps project money with the roles that see cost', () => {
    const whole = read('projects', 'list', 'accountant', projects);
    expect(whole.some((p) => p.value > 0)).toBe(true);
    for (const role of ['technicalEngineer', 'technician', 'storekeeper', 'maintenanceEngineer'] as RoleId[]) {
      const rows = read('projects', 'list', role, projects);
      expect(rows).toHaveLength(projects.length);
      expect(rows.every((p) => p.value === 0 && p.received === 0 && p.budget.material === 0)).toBe(true);
      expect(rows.every((p) => p.paymentTerms.length === 0 && p.boqItems.every((i) => i.unitCost === 0))).toBe(true);
    }
    const single = scopeRows('projects', 'get', as('technicalEngineer'), projects[0]);
    expect(single.value).toBe(0);
    // Sales sees the projects of its own clients, the Project Manager those he manages.
    expect(read('projects', 'list', 'salesEngineer', projects).every((p) => p.ownerId === 'emp-4')).toBe(true);
    expect(read('projects', 'list', 'projectManager', projects).every((p) => p.pmId === 'emp-12')).toBe(true);
  });

  it('shows a Sales Engineer the price of a BOQ, never its cost or margin', () => {
    const doc = boqs.find((b) => b.ownerId === 'emp-4' && b.items.some((i) => i.margin > 0));
    expect(doc).toBeDefined();
    if (!doc) return;
    const seen = scopeRows('presales', 'getBoq', engineer, doc);
    expect(seen.items.every((i) => i.margin === 0)).toBe(true);
    expect(boqTotals(seen).net).toBeCloseTo(boqTotals(doc).net, 2);
    expect(boqTotals(seen).totalCost).toBeCloseTo(boqTotals(doc).subtotal, 2);
    expect(scopeRows('presales', 'getBoq', manager, doc)).toEqual(doc);
  });

  it('keeps supplier bank details with whoever enters, verifies or pays to them', () => {
    const rows = suppliers.map((s) => ({ ...s, bankName: 'Bank', iban: 'AE000000000000000000001' }));
    expect(read('procurement', 'listSuppliers', 'procurementOfficer', rows).every((s) => s.iban)).toBe(true);
    for (const role of ['storekeeper', 'projectManager', 'technicalManager'] as RoleId[])
      expect(
        read('procurement', 'listSuppliers', role, rows).every((s) => !s.iban && !s.bankName),
        role
      ).toBe(true);
  });

  it('gives the site team only orders delivered to site, without prices', () => {
    const rows = [
      { ...purchaseOrders[0], directToSite: true },
      { ...purchaseOrders[1], directToSite: undefined }
    ];
    const seen = read('procurement', 'listPurchaseOrders', 'technician', rows);
    expect(seen.map((po) => po.id)).toEqual([purchaseOrders[0].id]);
    expect(seen[0].total).toBe(0);
    expect(seen[0].lines.every((l) => l.unitPrice === 0 && l.unitCost === 0)).toBe(true);
    expect(read('procurement', 'listPurchaseOrders', 'procurementOfficer', rows)).toEqual(rows);
  });

  it('narrows invoices and receipts to the clients of Sales and the projects of the Project Manager', () => {
    const clientOwner = (id: string) => clientById[id]?.ownerId;
    const sales = read('finance', 'listInvoices', 'salesEngineer', invoices);
    expect(sales.length).toBeGreaterThan(0);
    expect(sales.every((i) => clientOwner(i.clientId) === 'emp-4')).toBe(true);
    const pm = read('finance', 'listInvoices', 'projectManager', invoices);
    expect(pm.every((i) => projects.find((p) => p.id === i.projectId)?.pmId === 'emp-12')).toBe(true);
    const receipts = read('finance', 'listPayments', 'salesManager', payments);
    expect(receipts.length).toBeGreaterThan(0);
    expect(receipts.every((p) => p.direction === 'in' || !p.billId)).toBe(true);
    expect(read('finance', 'listPayments', 'accountant', payments)).toHaveLength(payments.length);
  });

  it('gives an employee their own HR records and those of their direct reports', () => {
    const mine = read('hr', 'listProfiles', 'salesEngineer', profiles);
    expect(mine.map((p) => p.employeeId)).toEqual(['emp-4']);
    const team = read('hr', 'listProfiles', 'salesManager', profiles);
    expect(team.every((p) => p.employeeId === 'emp-3' || p.managerId === 'emp-3')).toBe(true);
    expect(read('hr', 'listProfiles', 'hrManager', profiles)).toHaveLength(profiles.length);
    expect(read('hr', 'listLeave', 'technician', leaveRequests).every((l) => l.employeeId === 'emp-24')).toBe(true);
  });

  it('gives the Sales Manager sales against target, not revenue, cash or margins', () => {
    const seen = scopeRows('insights', 'figures', manager, companyFigures());
    expect(seen.months.every((m) => m.revenue === 0 && m.profit === 0 && m.cashIn === 0)).toBe(true);
    expect(seen.months.map((m) => m.sales)).toEqual(companyFigures().months.map((m) => m.sales));
    expect(seen.marginByProject).toEqual([]);
    expect(seen.topClients).toEqual([]);
  });

  it('shows the calendar of the departments a role sees', () => {
    const entry = (kind: CalendarEntry['kind'], dept: DeptId): CalendarEntry => ({
      id: kind,
      date: '2026-01-01',
      title: { en: kind, ar: kind },
      kind,
      dept,
      to: '/'
    });
    const rows = [entry('contract', 'sales'), entry('content', 'marketing'), entry('visit', 'maintenance')];
    const kinds = (role: RoleId) => read('insights', 'calendar', role, rows).map((e) => e.kind);
    expect(kinds('gm')).toEqual(['contract', 'content', 'visit']);
    expect(kinds('storekeeper')).toEqual([]);
    expect(kinds('maintenanceManager')).toEqual(['visit']);
    expect(read('insights', 'calendar', 'storekeeper', [entry('event', 'hr')])).toHaveLength(1);
  });

  it('leaves the records behind a workflow step out for roles that do not read their department', () => {
    const facts = {
      project: projects[0],
      po: purchaseOrders[0],
      invoice: invoices.find((i) => i.projectId === projects[0].id),
      testsDone: 1,
      testsTotal: 2
    };
    const seen = scopeRows('workflow', 'getFacts', as('maintenanceManager'), facts);
    expect(seen.project?.value).toBe(0);
    expect(seen.po).toBeUndefined();
    expect(seen.invoice).toBeUndefined();
    expect(seen.testsTotal).toBe(2);
  });

  it('shows Client 360 without invoices and receipts to whoever does not read them', async () => {
    const invoice = invoices.find((i) => i.paid > 0 && i.status !== 'void');
    const page = await clientsMock.get360({ id: invoice?.clientId ?? '' }, ctx('emp-1'));
    expect(page.invoices.length).toBeGreaterThan(0);
    // Part payments count: what was received and what is still open add up to what was invoiced.
    const owed = page.invoices.reduce((s, i) => s + i.balance, 0);
    expect(page.client.outstanding).toBeCloseTo(owed, 2);
    const seen = read('clients', 'get360', 'presalesEngineer', [page])[0];
    expect(seen.invoices).toEqual([]);
    expect(seen.timeline.some((e) => e.dept === 'finance')).toBe(false);
    expect(seen.projects).toEqual(page.projects);
    expect(read('clients', 'get360', 'salesManager', [page])[0].invoices).toEqual(page.invoices);
  });
});
