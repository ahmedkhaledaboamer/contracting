import type { L, RoleId } from '../../types/domain';
import { mayCall } from '../../lib/accessPolicy';
import { can } from '../../lib/permissions';

/* RPT-01: scheduled reports. The pages and modules match the backend's config/workspace.php. */

export type ReportFrequency = 'daily' | 'weekly' | 'monthly';
export const reportFrequencies: ReportFrequency[] = ['daily', 'weekly', 'monthly'];

export interface ReportSchedule {
  id: string;
  /** A report page's id, or `saved:<id>` for a report-builder report. */
  report: string;
  frequency: ReportFrequency;
  /** Weekly: 0 (Sunday) to 6. Monthly: 1 to 28. */
  day?: number;
  /** 0 to 23, business time. */
  hour: number;
  recipientIds: string[];
  /** Also emails each recipient the link, never the figures. */
  email: boolean;
  active: boolean;
  createdBy: string;
  nextRunAt: string;
  lastRunAt?: string;
}

export type ReportScheduleInput = Pick<
  ReportSchedule,
  'report' | 'frequency' | 'day' | 'hour' | 'recipientIds' | 'email' | 'active'
>;

export interface ReportPage {
  to: string;
  label: L;
  reads: (role: RoleId) => boolean;
}

const among =
  (...roles: RoleId[]) =>
  (role: RoleId) =>
    role === 'ceo' || role === 'gm' || roles.includes(role);

export const reportPages: Record<string, ReportPage> = {
  sales: {
    to: '/sales/reports',
    label: { en: 'Sales reports', ar: 'تقارير المبيعات' },
    reads: among('salesManager')
  },
  presales: {
    to: '/presales/reports',
    label: { en: 'Estimation reports', ar: 'تقارير الدراسات والعطاءات' },
    reads: among('salesManager', 'presalesEngineer')
  },
  technical: {
    to: '/technical/reports',
    label: { en: 'Site execution reports', ar: 'تقارير التنفيذ والمواقع' },
    reads: among('technicalManager', 'projectManager', 'technicalEngineer')
  },
  shortages: {
    to: '/procurement/shortages',
    label: { en: 'Material shortages', ar: 'نواقص المواد' },
    reads: among('procurementOfficer', 'procurementManager', 'projectManager')
  },
  supplierDelays: {
    to: '/procurement/supplier-delays',
    label: { en: 'Supplier delays', ar: 'تأخيرات الموردين' },
    reads: among('procurementOfficer', 'procurementManager')
  },
  store: {
    to: '/store/reports',
    label: { en: 'Inventory reports', ar: 'تقارير المخزون' },
    reads: among('procurementOfficer', 'procurementManager', 'storekeeper')
  },
  finance: {
    to: '/finance/reports',
    label: { en: 'Financial reports', ar: 'التقارير المالية' },
    reads: (role) => can(role, 'finance', 'view')
  },
  hr: {
    to: '/hr/reports',
    label: { en: 'HR reports', ar: 'تقارير الموارد البشرية' },
    reads: among('hrManager')
  },
  service: {
    to: '/service/reports',
    label: { en: 'Service reports', ar: 'تقارير الصيانة' },
    reads: among('maintenanceManager', 'customerServiceAgent')
  }
};

/** The list each report-builder module reads. */
const moduleLists: Record<string, [domain: string, operation: string]> = {
  invoices: ['finance', 'listInvoices'],
  payments: ['finance', 'listPayments'],
  projects: ['projects', 'list'],
  deals: ['sales', 'listDeals'],
  tickets: ['service', 'listTickets'],
  amc: ['service', 'listAmc'],
  inventory: ['store', 'listInventory'],
  employees: ['hr', 'listEmployees']
};

/** Whether a role may read a saved report on this module. */
export function readsModule(role: RoleId, module: string): boolean {
  const list = moduleLists[module];
  return Boolean(list) && mayCall(role, 'insights', 'listReports', true) && mayCall(role, list[0], list[1], true);
}

const HOUR_MS = 3_600_000;
/** The UAE keeps UTC+4 all year (utils/periods.ts). */
const OFFSET_MS = 4 * HOUR_MS;

/** The first time after `now`, in business time. */
export function nextRun({ frequency, day, hour }: Pick<ReportSchedule, 'frequency' | 'day' | 'hour'>, now: number) {
  const local = new Date(now + OFFSET_MS);
  const at = (dayOfMonth: number, month = local.getUTCMonth()) =>
    Date.UTC(local.getUTCFullYear(), month, dayOfMonth, hour) - OFFSET_MS;
  const today = local.getUTCDate();
  let next: number;
  if (frequency === 'monthly') {
    next = at(day ?? 1);
    if (next <= now) next = at(day ?? 1, local.getUTCMonth() + 1);
  } else {
    const ahead = frequency === 'weekly' ? ((day ?? 0) - local.getUTCDay() + 7) % 7 : 0;
    next = at(today + ahead);
    if (next <= now) next = at(today + ahead + (frequency === 'weekly' ? 7 : 1));
  }
  return new Date(next).toISOString();
}
