import { applyOrgRow, orgImportContext } from '../features/hr/orgEngine';
import { clients } from '../data/clients';
import { suppliers } from '../data/suppliers';
import { inventory } from '../data/inventory';
import { employees } from '../data/employees';
import { profiles } from '../data/hr';
import type { Client, Employee } from '../types/domain';
import type { InventoryItem, Supplier } from '../types/operations';
import { projects } from '../data/projects';
import { bills, invoices } from '../data/finance';
import { fixedAssets } from '../data/fixedAssets';
import { stockMovements } from '../data/procurement';
import { warehouses } from '../data/suppliers';
import { nextCode } from '../data/settings';
import { accounts } from '../data/accounting';
import type { ProjectType } from '../types/domain';
import type { Project, ProjectStatus } from '../types/operations';
import type { AccountType } from '../types/accounting';
import type { FixedAssetCategory } from '../types/fixedAssets';
import type { InvoiceStatus, VatTreatment } from '../types/backoffice';
import type {
  ExistingImportRecord,
  ImportDryRun,
  ImportEntity,
  ImportMapping,
  ImportRowResult
} from '../features/migration/contracts';
import type { LegacyContext } from '../features/migration/legacyRows';
import { addsOnlyPreview, dryRunLegacyImport, type MigrationContext } from '../features/migration/engine';
import {
  applyImportBatch,
  markPreviewApplied,
  previewToApply,
  rememberPreview,
  submitOpeningBalances,
  type ImportBatch
} from '../features/migration/store';
import { auditSensitive } from '../features/security/audit';
import { createAccount, hasOpeningEntry, isClosed, syncLedger, trialBalance } from '../features/accounting/engine';
import { systemsByProjectType } from '../config/projectTypes';
import { partners } from '../data/salesRecords';
import { campaignById, campaigns } from '../data/campaigns';
import { campaignRecords } from '../data/marketing';
import { amcContracts, tickets } from '../data/finance';
import { companyAssets, payrollHistory, timePolicy, vehicleDetails } from '../data/hr';
import { appSettings, holidayDates } from '../data/settings';
import { adjustBalance } from '../features/hr/timeEngine';
import type { PayslipMethod } from '../features/hr/payrollHistory';
import { firstRunMonth } from '../features/hr/payEngine';
import { addBusinessHours } from '../utils/businessTime';
import { businessDay } from '../utils/periods';
import { masterImportEntities } from '../features/migration/contracts';
import { catalog, catalogPriceHistory } from '../data/catalog';
import { applyPrices } from '../features/presales/catalogPricing';
import { rowPrices } from '../features/migration/priceListRows';
import { applyBudgetRow, budgetImportContext } from '../features/accounting/budgets';
import type { CatalogProduct } from '../types/domain';
import type { RecordContext } from '../features/migration/recordRows';
import type { AmcTerm, AssetKind, TicketKind } from '../types/backoffice';
import type { Partner, TicketPriority } from '../types/records';
import type { SystemId } from '../types/domain';
import { isHistoryEntity } from '../features/migration/history/spec';
import { applyHistoryRow, historyContext } from './historyImport';

const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
const isMatch = (row: ImportRowResult, code?: string, email?: string, phone?: string) =>
  (row.values.code && normalized(row.values.code) === normalized(code)) ||
  (row.values.email && normalized(row.values.email) === normalized(email)) ||
  (row.values.phone && normalized(row.values.phone) === normalized(phone));

function upsertCustomer(row: ImportRowResult) {
  const found = clients.find((item) => isMatch(row, item.code, item.contacts[0]?.email, item.contacts[0]?.phone));
  const name = { en: row.values.name, ar: row.values.name };
  const contact = {
    name,
    role: { en: 'Primary contact', ar: 'Primary contact' },
    email: row.values.email,
    phone: row.values.phone
  };
  if (found) {
    Object.assign(found, { code: row.values.code, name });
    found.contacts[0] = contact;
    return;
  }
  const created: Client = {
    id: `cl-import-${row.values.code}`,
    code: row.values.code,
    name,
    type: 'company',
    status: 'prospect',
    cityId: 'dubai',
    country: 'AE',
    currency: 'AED',
    ownerId: 'emp-3',
    contacts: [contact],
    systems: [],
    lifetimeValue: 0,
    outstanding: 0,
    since: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    campaignId: 'MKT-001',
    vat: 5
  };
  clients.push(created);
}

function upsertSupplier(row: ImportRowResult) {
  const found = suppliers.find((item) => isMatch(row, item.code, item.email, item.phone));
  const values: Partial<Supplier> = {
    code: row.values.code,
    name: { en: row.values.name, ar: row.values.name },
    contact: { en: row.values.name, ar: row.values.name },
    email: row.values.email,
    phone: row.values.phone
  };
  if (found) Object.assign(found, values);
  else
    suppliers.push({
      id: `sup-import-${row.values.code}`,
      categories: [],
      rating: 0,
      leadDays: 0,
      paymentTerms: { en: 'To be confirmed', ar: 'To be confirmed' },
      warrantyMonths: 0,
      country: 'AE',
      status: 'active',
      ...(values as Pick<Supplier, 'code' | 'name' | 'contact' | 'email' | 'phone'>)
    });
}

function upsertInventory(row: ImportRowResult) {
  const found = inventory.find((item) => normalized(item.sku) === normalized(row.values.code));
  const values: Partial<InventoryItem> = {
    sku: row.values.code,
    name: { en: row.values.name, ar: row.values.name },
    model: row.values.model
  };
  if (found) Object.assign(found, values);
  else
    inventory.push({
      id: `it-import-${row.values.code}`,
      system: 'finishes',
      brand: 'Legacy import',
      unitCost: 0,
      minStock: 0,
      stock: { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
      serialized: false,
      serials: [],
      lastMovement: new Date().toISOString(),
      ...(values as Pick<InventoryItem, 'sku' | 'name' | 'model'>)
    });
}

function upsertEmployee(row: ImportRowResult) {
  const found = employees.find((item) => isMatch(row, item.code, item.email, item.phone));
  const values: Partial<Employee> = {
    name: { en: row.values.name, ar: row.values.name },
    email: row.values.email,
    phone: row.values.phone
  };
  if (found) Object.assign(found, values);
  else {
    const employee: Employee = {
      id: row.values.code,
      code: row.values.code,
      title: { en: 'Legacy imported employee', ar: 'Legacy imported employee' },
      dept: 'hr',
      branch: 'dubai',
      ...(values as Pick<Employee, 'name' | 'email' | 'phone'>)
    };
    employees.push(employee);
    profiles.push({
      employeeId: employee.id,
      managerId: 'emp-15',
      hireDate: new Date().toISOString(),
      birthDate: new Date(1990, 0, 1).toISOString(),
      nationality: { en: 'To be confirmed', ar: 'To be confirmed' },
      nationalId: '',
      contractType: 'permanent',
      contractEnd: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString(),
      basic: 0,
      allowances: 0,
      balances: { annual: 0, sick: 0, emergency: 0 }
    });
  }
}

function legacyContext(): LegacyContext {
  return {
    accounts,
    suppliers: suppliers.map((s) => ({ id: s.id, code: s.code, names: [s.name.en, s.name.ar] })),
    bills: bills.map((b) => ({ supplierId: b.supplierId, number: b.invoiceNo ?? '' })),
    items: inventory.map((i) => ({
      id: i.id,
      sku: i.sku,
      serialized: Boolean(i.serialized),
      stores: warehouses.filter((w) => stocked(i, w.id)).map((w) => w.id)
    })),
    warehouses: warehouses.map((w) => ({ id: w.id, names: [w.name.en, w.name.ar] })),
    assetCodes: fixedAssets.map((a) => a.code),
    projectByCode: (value) => {
      const p = projects.find((x) =>
        [x.code, x.contractCode].some((code) => code && normalized(code) === normalized(value))
      );
      return p && { id: p.id, openSchedule: Boolean(p.migrated) && p.paymentTerms.length === 0 };
    },
    balances: (to) => new Map(trialBalance({ to }).rows.map((r) => [r.code, r.closing]))
  };
}

const stocked = (item: InventoryItem, warehouseId: string) =>
  (item.stock[warehouseId] ?? 0) !== 0 ||
  stockMovements.some((m) => m.itemId === item.id && m.warehouseId === warehouseId);

const atMidnight = (day: string) => new Date(`${day}T00:00:00Z`).toISOString();

function importAccount({ values: v }: ImportRowResult, actorId: string) {
  if (v.mapTo) {
    const account = accounts.find((a) => a.code === v.mapTo);
    if (account) account.legacyCodes = [...new Set([...(account.legacyCodes ?? []), v.code])];
    return;
  }
  const parent = v.parent ? accounts.find((a) => a.code === v.parent) : undefined;
  if (!accounts.some((a) => a.code === v.code))
    createAccount(
      {
        code: v.code,
        nameEn: v.name,
        nameAr: v.nameAr || v.name,
        type: v.type as AccountType,
        parentId: parent?.id,
        isHeader: v.heading === 'yes'
      },
      actorId
    );
}

/** Headings before the accounts under them, whatever the order of the file. */
const parentsFirst = (rows: ImportRowResult[]) => {
  const depth = (row: ImportRowResult, left = 20): number => {
    const parent = rows.find((r) => r !== row && r.values.code === row.values.parent);
    return parent && left > 0 ? 1 + depth(parent, left - 1) : 0;
  };
  return [...rows].sort((a, b) => depth(a) - depth(b));
};

function importBill({ values: v }: ImportRowResult, actorId: string) {
  if (bills.some((b) => b.supplierId === v.supplierId && normalized(b.invoiceNo) === normalized(v.number))) return;
  const paid = Number(v.amountPaid || 0);
  bills.unshift({
    id: `bill-import-${v.supplierId}-${v.number}`,
    code: nextCode('bill'),
    poId: '',
    poCode: v.number,
    invoiceNo: v.number,
    enteredBy: actorId,
    supplierId: v.supplierId,
    projectId: v.projectId ?? '',
    currency: 'AED',
    amount: Number(v.amount),
    vatTreatment: v.vatTreatment as VatTreatment,
    paid,
    issueDate: atMidnight(v.issueDate),
    dueDate: atMidnight(v.dueDate),
    status: v.dueDate < new Date().toISOString().slice(0, 10) ? 'overdue' : paid > 0 ? 'partial' : 'open',
    migrated: true
  });
}

function importStock({ values: v }: ImportRowResult, actorId: string) {
  const item = inventory.find((i) => i.id === v.itemId);
  if (!item || stocked(item, v.warehouseId)) return;
  const qty = Number(v.quantity);
  if (v.unitCost) item.unitCost = Number(v.unitCost);
  item.stock = { ...item.stock, [v.warehouseId]: qty };
  item.lastMovement = new Date().toISOString();
  stockMovements.unshift({
    id: `mv-import-${item.id}-${v.warehouseId}`,
    code: nextCode('stockMovement'),
    kind: 'adjustment',
    itemId: item.id,
    warehouseId: v.warehouseId,
    qty,
    ref: 'OPENING',
    by: actorId,
    date: item.lastMovement
  });
}

/** Depreciated here from the month given; what was charged before it is the accumulated figure. */
function importAsset({ values: v }: ImportRowResult) {
  if (fixedAssets.some((a) => normalized(a.code) === normalized(v.code))) return;
  const kind = v.category as FixedAssetCategory;
  fixedAssets.unshift({
    assetId: `fa-import-${v.code}`,
    code: v.code,
    name: v.name,
    kind,
    cost: Number(v.cost),
    residualValue: Number(v.residualValue),
    usefulLifeMonths: Number(v.usefulLifeMonths),
    startDate: `${v.startDate.slice(0, 7)}-01`,
    openingAccumulated: Number(v.accumulated),
    inHr: false,
    costAccount: kind === 'vehicle' ? 'vehicles' : kind === 'tool' ? 'fixedAssets' : 'officeEquipment'
  });
}

function importInstallment({ values: v }: ImportRowResult) {
  const project = projects.find((p) => p.id === v.projectId);
  project?.paymentTerms.push({
    id: `term-${project.paymentTerms.length + 1}`,
    label: { en: v.label, ar: v.label },
    percent: Number(v.percent)
  });
}

/** What a department's records hold now (recordRows). */
function recordContext(actorId?: string): RecordContext {
  const allAssets = [...companyAssets, ...fixedAssets];
  return {
    actorId,
    today: businessDay(Date.now()),
    partnerCodes: partners.map((p) => p.code),
    campaignIds: campaigns.map((c) => c.id),
    amcCodes: amcContracts.map((a) => a.code),
    ticketCodes: tickets.map((t) => t.code),
    assetCodes: allAssets.map((a) => a.code),
    serials: allAssets.map((a) => a.serial ?? '').filter(Boolean),
    plates: Object.values(vehicleDetails)
      .map((d) => d.plate ?? '')
      .filter(Boolean),
    clients: clients.map((c) => ({ id: c.id, code: c.code, names: [c.name.en, c.name.ar] })),
    projects: projects.map((p) => ({ id: p.id, code: p.code, clientId: p.clientId, contractCode: p.contractCode })),
    amcProjectIds: amcContracts.map((a) => a.projectId ?? '').filter(Boolean),
    employees: employees.map((e) => ({
      id: e.id,
      code: e.code,
      profile: profiles.some((p) => p.employeeId === e.id)
    })),
    leaveTypes: timePolicy.leaveTypes.map((t) => ({ id: t.id, names: [t.name.en, t.name.ar], days: t.days })),
    priorities: Object.keys(appSettings.slaHours),
    defaultPriority: 'medium',
    payslipKeys: payrollHistory.map((h) => `${h.employeeId}|${h.month}`),
    firstRunMonth: firstRunMonth(businessDay(Date.now()).slice(0, 7))
  };
}

const list = (value: string) => (value ? value.split(';') : []);
const dubaiMidnight = (day: string) => new Date(`${day}T00:00:00+04:00`).toISOString();

function importPartner({ values: v }: ImportRowResult, actorId: string) {
  if (partners.some((p) => normalized(p.code) === normalized(v.code))) return;
  partners.unshift({
    id: `pt-import-${v.code}`,
    code: v.code,
    name: { en: v.name, ar: v.nameAr || v.name },
    type: v.partnerType as Partner['type'],
    contact: { en: v.contact, ar: v.contact },
    phone: v.phone,
    cityId: v.city,
    specialty: list(v.specialty) as SystemId[],
    rating: 0,
    activeProjects: 0,
    status: v.status as 'active' | 'inactive',
    ownerId: '',
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a contractor or consultant', v.code);
}

function importCampaign({ values: v }: ImportRowResult, actorId: string) {
  if (campaigns.some((c) => normalized(c.id) === normalized(v.code))) return;
  const campaign = {
    id: v.code,
    name: { en: v.name, ar: v.nameAr || v.name },
    channel: { en: v.channel, ar: v.channel }
  };
  campaigns.push(campaign);
  campaignById[v.code] = campaign;
  campaignRecords.push({
    id: v.code,
    status: v.status as 'planned' | 'active' | 'paused' | 'completed',
    budget: Number(v.budget),
    spent: Number(v.spent),
    impressions: Number(v.impressions),
    clicks: Number(v.clicks),
    startDate: atMidnight(v.startDate),
    endDate: atMidnight(v.endDate),
    metricsSource: 'manual',
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a campaign', v.code);
}

/** The contract and its current term, without visits or an invoice: those were the old system's. */
function importAmc({ values: v }: ImportRowResult, actorId: string) {
  if (
    amcContracts.some((a) => normalized(a.code) === normalized(v.code) || (v.projectId && a.projectId === v.projectId))
  )
    return;
  const project = projects.find((p) => p.id === v.projectId);
  const client = clients.find((c) => c.id === v.clientId);
  const term: AmcTerm = {
    no: 1,
    startDate: v.startDate,
    endDate: v.endDate,
    value: Number(v.value),
    visitsPerYear: Number(v.visitsPerYear),
    responseHours: Number(v.responseHours),
    partsIncluded: v.partsIncluded === 'yes',
    createdAt: new Date().toISOString(),
    createdBy: actorId
  };
  amcContracts.unshift({
    id: `amc-import-${v.code}`,
    code: v.code,
    projectId: project?.id,
    clientId: v.clientId,
    salesOwnerId: project?.ownerId ?? client?.ownerId,
    ...(project ? {} : { site: { address: v.siteAddress } }),
    coverage: v.coverage ? (list(v.coverage) as SystemId[]) : [...(project?.systems ?? [])],
    visitsPerYear: term.visitsPerYear,
    responseHours: term.responseHours,
    partsIncluded: term.partsIncluded,
    value: term.value,
    currency: 'AED',
    startDate: term.startDate,
    endDate: term.endDate,
    terms: [term],
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a maintenance contract', v.code);
}

/** Closed as history: confirmed by whoever imported it, its SLA counted from the day it was opened. */
function importTicket({ values: v }: ImportRowResult, actorId: string) {
  if (tickets.some((t) => normalized(t.code) === normalized(v.code))) return;
  const priority = v.priority as TicketPriority;
  const openedAt = dubaiMidnight(v.openedAt);
  const resolvedAt = dubaiMidnight(v.resolvedAt);
  tickets.unshift({
    id: `tkt-import-${v.code}`,
    code: v.code,
    kind: v.ticketKind as TicketKind,
    maintenance: 'corrective',
    clientId: v.clientId,
    projectId: v.projectId,
    system: v.system as SystemId,
    subject: { en: v.subject, ar: v.subject },
    priority,
    status: 'closed',
    techId: v.techId,
    openedAt,
    slaDue: addBusinessHours(openedAt, appSettings.slaHours[priority], appSettings.businessHours, holidayDates()),
    resolvedAt,
    closure: { confirmedBy: actorId, confirmedAt: resolvedAt, customerNote: 'Imported from the old system' },
    csat: v.csat ? Number(v.csat) : undefined,
    photos: [],
    history: [
      {
        id: `th-import-${v.code}`,
        time: new Date().toISOString(),
        actorId,
        action: { en: 'Imported from the old system', ar: 'استُورد من النظام القديم' }
      }
    ],
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a closed service ticket', v.code);
}

function importVehicle({ values: v }: ImportRowResult, actorId: string) {
  if ([...companyAssets, ...fixedAssets].some((a) => normalized(a.code) === normalized(v.code))) return;
  const id = `as-import-${v.code}`;
  companyAssets.unshift({
    id,
    code: v.code,
    kind: 'vehicle' as AssetKind,
    name: v.name,
    serial: v.serial,
    status: 'available',
    purchaseDate: v.purchaseDate || undefined,
    migrated: true
  });
  vehicleDetails[id] = {
    plate: v.plate || undefined,
    licenceExpiry: v.licenceExpiry || undefined,
    insuranceExpiry: v.insuranceExpiry || undefined,
    mileage: Number(v.mileage)
  };
  auditSensitive(actorId, 'dataImport', 'imported a vehicle', v.code);
}

/** The balance on the day of the move: the difference is booked as an adjustment, with its reason. */
function importLeaveBalance({ values: v }: ImportRowResult, actorId: string) {
  const current = profiles.find((p) => p.employeeId === v.employeeId)?.balances[v.leaveType] ?? 0;
  const change = Math.round((Number(v.days) - current) * 100) / 100;
  if (change !== 0)
    adjustBalance(v.employeeId, v.leaveType, change, 'Opening leave balance imported from the old system', actorId);
}

/**
 * A read-only payslip of a month the old system paid. Nothing posts to the ledger (its cost is in the opening
 * balances) and nothing reads it for loans, deductions, leave or the end-of-service benefit.
 */
function importPayslip({ values: v }: ImportRowResult, actorId: string) {
  if (
    v.month >= firstRunMonth(businessDay(Date.now()).slice(0, 7)) ||
    payrollHistory.some((h) => h.employeeId === v.employeeId && h.month === v.month)
  )
    return;
  const id = `ph-${v.employeeId}-${v.month}`;
  payrollHistory.push({
    id,
    employeeId: v.employeeId,
    month: v.month,
    basic: Number(v.basic),
    allowances: Number(v.allowances),
    overtime: Number(v.overtime),
    deductions: Number(v.deductions),
    net: Number(v.net),
    paidDate: v.paidDate,
    method: v.paymentMethod as PayslipMethod,
    reference: v.reference || undefined,
    importedBy: actorId,
    importedAt: new Date().toISOString(),
    imported: true
  });
  // Who and which month, not the amounts: the audit trail is read more widely than payroll.
  auditSensitive(actorId, 'dataImport', 'imported a payslip from the old system', id);
}

/** What the records and books hold now, for previewing projects, invoices and opening balances. */
export function migrationContext(actorId?: string): MigrationContext {
  syncLedger();
  return {
    clients: clients.map((c) => ({ id: c.id, code: c.code, names: [c.name.en, c.name.ar] })),
    projects: projects.map((p) => ({ id: p.id, code: p.code, clientId: p.clientId, contractCode: p.contractCode })),
    invoiceNumbers: invoices.map((i) => i.code),
    accounts,
    legacy: legacyContext(),
    records: recordContext(actorId),
    history: historyContext(actorId),
    budgets: budgetImportContext(),
    org: orgImportContext(employees),
    catalog,
    isClosed,
    openingExists: hasOpeningEntry
  };
}

function createProject(row: ImportRowResult, actorId: string) {
  const v = row.values;
  const id = `prj-import-${v.code}`;
  const type = v.type as ProjectType;
  const value = Number(v.contractValue);
  const baseline = v.budgetBaseline ? Number(v.budgetBaseline) : 0;
  const project: Project = {
    id,
    code: v.code,
    title: { en: v.name, ar: v.name },
    clientId: v.clientId,
    ownerId: clients.find((c) => c.id === v.clientId)?.ownerId ?? 'emp-3',
    pmId: 'emp-12',
    engineerId: '',
    supervisorId: '',
    technicianIds: [],
    consultantId: '',
    contractorId: '',
    surveyCode: '',
    boqCode: '',
    quotationCode: '',
    contractCode: '',
    currency: 'AED',
    value,
    systems: [...systemsByProjectType[type]],
    projectType: type,
    boqItems: [],
    paymentTerms: [],
    status: v.status as ProjectStatus,
    health: 'onTrack',
    startDate: new Date(`${v.startDate}T00:00:00Z`).toISOString(),
    endDate: new Date(`${v.targetDate}T00:00:00Z`).toISOString(),
    phases: [],
    milestones: [],
    areas: [],
    progressSubmissions: [],
    variations: [],
    // The legacy file gives one baseline figure; it is kept as "other" until the PM splits it by category.
    budget: {
      material: 0,
      labor: 0,
      subcontract: 0,
      other: baseline,
      laborActual: 0,
      subcontractActual: 0,
      otherActual: 0
    },
    budgetBaseline: baseline
      ? {
          material: 0,
          labor: 0,
          subcontract: 0,
          other: baseline,
          total: baseline,
          setAt: new Date().toISOString(),
          setBy: actorId
        }
      : undefined,
    received: 0,
    logs: [],
    issues: [],
    events: [],
    documents: [],
    delayRecords: [],
    cityId: v.city,
    migrated: true,
    // PRJ-02: work already under way in the old system keeps going; one still planning submits its baseline here.
    ...(v.status === 'planning'
      ? {}
      : {
          baselineApproval: {
            status: 'approved' as const,
            decidedBy: actorId,
            decidedAt: new Date().toISOString(),
            note: 'Imported',
            history: [{ action: 'approved' as const, by: actorId, at: new Date().toISOString(), note: 'Imported' }]
          }
        })
  };
  projects.unshift(project);
}

function createInvoice(row: ImportRowResult) {
  const v = row.values;
  const treatment = v.vatTreatment as VatTreatment;
  const total = Number(v.amount);
  const rate = treatment === 'standard' ? 5 : 0;
  const net = Math.round((total / (1 + rate / 100)) * 100) / 100;
  const paid = Number(v.amountPaid || 0);
  const overdue = v.dueDate < new Date().toISOString().slice(0, 10);
  const status: InvoiceStatus = overdue ? 'overdue' : paid > 0 ? 'partial' : 'sent';
  invoices.unshift({
    id: `inv-import-${v.number}`,
    code: v.number,
    projectId: v.projectId,
    clientId: v.clientId,
    kind: 'progress',
    label: { en: 'Migrated open invoice', ar: 'فاتورة مفتوحة مرحّلة' },
    currency: 'AED',
    net,
    vatTreatment: treatment,
    vatRate: rate,
    vat: Math.round((total - net) * 100) / 100,
    total,
    paid,
    status,
    issueDate: new Date(`${v.issueDate}T00:00:00Z`).toISOString(),
    dueDate: new Date(`${v.dueDate}T00:00:00Z`).toISOString(),
    migrated: true
  });
}

function applyLegacyRows(dryRun: ImportDryRun, actorId: string) {
  const history = isHistoryEntity(dryRun.entity) ? historyContext(actorId) : undefined;
  (dryRun.entity === 'accounts' ? parentsFirst(dryRun.rows) : dryRun.rows)
    .filter((row) => row.action !== 'rejected')
    .forEach((row) => {
      if (dryRun.entity === 'customers') upsertCustomer(row);
      else if (dryRun.entity === 'suppliers') upsertSupplier(row);
      else if (dryRun.entity === 'inventory') upsertInventory(row);
      else if (dryRun.entity === 'employees') upsertEmployee(row);
      else if (dryRun.entity === 'projects') createProject(row, actorId);
      else if (dryRun.entity === 'invoices') createInvoice(row);
      else if (dryRun.entity === 'accounts') importAccount(row, actorId);
      else if (dryRun.entity === 'bills') importBill(row, actorId);
      else if (dryRun.entity === 'openStock') importStock(row, actorId);
      else if (dryRun.entity === 'fixedAssets') importAsset(row);
      else if (dryRun.entity === 'installments') importInstallment(row);
      else if (dryRun.entity === 'partners') importPartner(row, actorId);
      else if (dryRun.entity === 'campaigns') importCampaign(row, actorId);
      else if (dryRun.entity === 'amcContracts') importAmc(row, actorId);
      else if (dryRun.entity === 'serviceTickets') importTicket(row, actorId);
      else if (dryRun.entity === 'vehicles') importVehicle(row, actorId);
      else if (dryRun.entity === 'leaveBalances') importLeaveBalance(row, actorId);
      else if (dryRun.entity === 'payrollHistory') importPayslip(row, actorId);
      else if (dryRun.entity === 'catalogPrices') importCatalogPrices(row, actorId);
      else if (dryRun.entity === 'budgets') applyBudgetRow(row.values, actorId);
      else if (dryRun.entity === 'departments' || dryRun.entity === 'jobTitles')
        applyOrgRow(dryRun.entity, row.values, actorId, employees);
      else if (history && isHistoryEntity(dryRun.entity)) applyHistoryRow(dryRun.entity, row, actorId, history);
    });
}

/** PRE-02: a price-list row updates its item's prices (each change into the history), or adds the item. */
function importCatalogPrices(row: ImportRowResult, actorId: string) {
  const v = row.values;
  const prices = rowPrices(v);
  const existing = v.materialId ? catalog.find((p) => p.id === v.materialId) : undefined;
  const item: CatalogProduct = existing ?? {
    id: `p-${catalog.length + 1}`,
    system: v.system as SystemId,
    name: { en: v.name, ar: v.nameAr || v.name },
    brand: v.brand.trim(),
    model: v.code.trim(),
    unitCost: Number(v.unitCost)
  };
  applyPrices(item, prices, actorId, 'import', {
    effectiveDate: v.effectiveDate || undefined,
    note: v.note || undefined,
    isNew: !existing,
    history: catalogPriceHistory
  });
  if (!existing) catalog.unshift(item);
  auditSensitive(actorId, 'dataImport', existing ? 'updated catalog prices' : 'added a catalog item', item.id);
}

/** Customers, suppliers, items and employees on file, to match an imported row by code, email or phone. */
function existingRecords(entity: ImportEntity): ExistingImportRecord[] {
  if (entity === 'customers')
    return clients.map((c) => ({ code: c.code, email: c.contacts[0]?.email, phone: c.contacts[0]?.phone }));
  if (entity === 'suppliers') return suppliers.map((s) => ({ code: s.code, email: s.email, phone: s.phone }));
  if (entity === 'inventory') return inventory.map((i) => ({ code: i.sku }));
  return employees.map((e) => ({ code: e.code, email: e.email, phone: e.phone }));
}

/** The preview, saved so that apply uses exactly what was checked here. */
export function previewLegacyImport(input: {
  entity: ImportEntity;
  csv: string;
  mapping: ImportMapping;
  existing: ExistingImportRecord[];
  /** Not the System Administrator: rows already on file are refused. */
  addsOnly?: boolean;
  actorId?: string;
}): ImportDryRun {
  const master = masterImportEntities.includes(input.entity);
  const preview = dryRunLegacyImport(
    input.entity,
    input.csv,
    input.mapping,
    // As the API does: what is on file is read here, not taken from the screen.
    master ? existingRecords(input.entity) : input.existing,
    master ? undefined : migrationContext(input.actorId)
  );
  // The other kinds only create (or, for leave balances, set what HR keeps).
  return rememberPreview(input.addsOnly && master ? addsOnlyPreview(preview) : preview);
}

/**
 * Applies a saved preview once. Opening balances are not posted here: they wait for the Accountant
 * (approveOpeningBalances). Projects and invoices skip a code that was created since the preview.
 */
export function applyLegacyImport(previewId: string | undefined, actorId: string): ImportBatch {
  const preview = previewToApply(previewId);
  if (preview.fileErrors?.length) throw new Error(preview.fileErrors[0]);
  if (preview.toCreate + preview.toUpdate === 0) throw new Error('migration.errors.nothingToApply');
  if (preview.entity === 'openingBalances') {
    const opening = submitOpeningBalances(preview, actorId);
    markPreviewApplied(preview.id ?? '');
    auditSensitive(actorId, 'dataImport', 'submitted migrated opening balances for approval', opening.id);
    return applyImportBatch(preview, actorId, opening.id);
  }
  const taken = new Set(
    (preview.entity === 'projects' ? projects.map((p) => p.code) : invoices.map((i) => i.code)).map((code) =>
      code.toLowerCase()
    )
  );
  const key = preview.entity === 'invoices' ? 'number' : 'code';
  const linked = preview.entity === 'projects' || preview.entity === 'invoices';
  const rows = linked ? preview.rows.filter((row) => !taken.has((row.values[key] ?? '').toLowerCase())) : preview.rows;
  applyLegacyRows({ ...preview, rows }, actorId);
  markPreviewApplied(preview.id ?? '');
  const batch = applyImportBatch(preview, actorId);
  auditSensitive(actorId, 'dataImport', 'applied legacy data import', `${preview.entity}:${batch.id}`);
  return batch;
}
