import type { TFunction } from 'i18next';
import { exportCsv } from '../../lib/exportTable';
import { BUSINESS_TIME_ZONE } from '../../utils/periods';
import type { DashboardData } from './buildDashboard';

/** What every dashboard export states (DASH-09): the filters, time zone, currency, who and when. */
export interface ExportMeta {
  range: string;
  branch: string;
  user: string;
  generatedAt: string;
}

/** The business time zone every dashboard period and export uses (utils/periods.ts). */
export const DASHBOARD_TIME_ZONE = BUSINESS_TIME_ZONE;

/** The figures behind the money sections as rows: section, metric, value (AED or %). */
export function dashboardRows(data: DashboardData, t: TFunction): (string | number)[][] {
  const m = data.finance;
  const c = data.cash;
  const s = data.sales;
  const row = (section: string, key: string, value: number) => [t(section), t(key), Math.round(value * 100) / 100];
  const fin = 'dashboard.money.revenueTitle';
  const cash = 'dashboard.money.cashTitle';
  const sales = 'dashboard.money.salesTitle';
  const col = 'dashboard.money.collectionsTitle';
  return [
    row(fin, 'dashboard.money.signedSales', m.signedSales),
    row(fin, 'dashboard.money.invoiced', m.invoicedRevenue),
    row(fin, 'dashboard.money.recognized', m.recognizedRevenue),
    row(fin, 'dashboard.money.cashReceived', m.cashReceived),
    row(fin, 'dashboard.money.grossProfit', m.grossProfit),
    row(fin, 'dashboard.money.grossMargin', m.grossMargin),
    row(fin, 'dashboard.money.netProfit', m.netProfit),
    row(fin, 'dashboard.money.netMargin', m.netMargin),
    row(cash, 'dashboard.money.opening', c.opening),
    row(cash, 'dashboard.money.receipts', c.receipts),
    row(cash, 'dashboard.money.payments', c.payments),
    row(cash, 'dashboard.money.closing', c.closing),
    row(cash, 'dashboard.money.forecast', c.forecast30),
    row(cash, 'dashboard.money.overdueAr', c.overdueAr),
    row(sales, 'dashboard.money.achieved', s.achieved),
    row(sales, 'dashboard.money.target', s.target),
    row(sales, 'dashboard.money.weighted', s.weightedPipeline),
    row(sales, 'dashboard.money.winRate', s.winRate),
    row(sales, 'dashboard.money.avgDeal', s.avgDealSize),
    row(sales, 'dashboard.money.cycle', s.cycleDays),
    row(col, 'dashboard.money.due', data.collections.due),
    row(col, 'dashboard.money.overdue', data.collections.overdue)
  ];
}

/** The lines heading every dashboard export: the filters, the dates covered, time zone, currency, user and time. */
export function dashboardExportHeader(data: DashboardData, meta: ExportMeta, t: TFunction): (string | number)[][] {
  return [
    [t('dashboard.export.period'), meta.range, ''],
    [t('dashboard.export.dates'), `${data.period.from} / ${data.period.to}`, ''],
    [t('dashboard.export.branch'), meta.branch, ''],
    [t('dashboard.export.timeZone'), DASHBOARD_TIME_ZONE, ''],
    [t('dashboard.export.currency'), 'AED', ''],
    [t('dashboard.export.by'), meta.user, ''],
    [t('dashboard.export.generatedAt'), meta.generatedAt, ''],
    ['', '', '']
  ];
}

/** CSV of the dashboard figures, under the export header. */
export function exportDashboardCsv(data: DashboardData, meta: ExportMeta, t: TFunction, rtl: boolean) {
  exportCsv({
    name: `dashboard-${meta.generatedAt.slice(0, 10)}`,
    title: t('dashboard.title'),
    rtl,
    headers: [t('dashboard.export.section'), t('dashboard.export.metric'), t('dashboard.export.value')],
    rows: [...dashboardExportHeader(data, meta, t), ...dashboardRows(data, t)]
  });
}
