import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BookmarkIcon, ChartColumnIcon, DownloadIcon, PrinterIcon, Trash2Icon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { Client, Deal, Employee } from '../../../types/domain';
import type { AmcContract, Invoice, Payment, SavedReport, Ticket } from '../../../types/backoffice';
import type { InventoryItem, Project } from '../../../types/operations';
import { savedReportKeys } from '../../../lib/api/queryKeys';

import { mayCall } from '../../../lib/accessPolicy';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { exportXlsx, printTable } from '../../../lib/exportTable';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { projectProgress } from '../../../utils/projects';
import { totalStock } from '../../../utils/stock';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Input, Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SimpleBarChart, SimpleLineChart, SimplePieChart } from '../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { cn } from '../../../lib/cn';
import { useDashboard } from '../../dashboard/api';
import { DepartmentScorecards } from '../../dashboard/components/DepartmentScorecards';
import { BudgetReportCard } from '../components/BudgetReportCard';
import { DepartmentRiskReport } from '../components/DepartmentRiskReport';
import { AuditLogTable } from '../components/AuditLogTable';
import { DataAccessTable, LegalHoldsPanel } from '../components/EventIntegrityTabs';
import { Tabs } from '../../../components/ui/Tabs';
import { EmployeePerformance } from '../../dashboard/components/EmployeePerformance';
import { PerformanceChart } from '../../dashboard/components/PerformanceChart';

import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { insightsRepository } from '../../../features/insights/repository';
import {
  useAmcList,
  useClientById,
  useDealList,
  useEmployeeById,
  useEmployeeList,
  useInventoryList,
  useInvoiceList,
  usePaymentList,
  useProjectList,
  useTicketList
} from '../../../hooks/useLookups';

export function CompanyPerformancePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useDashboard();
  const money = (v: number) => f.money(v, { compact: true });
  const avg = data ? Math.round(data.departments.reduce((s, d) => s + d.score, 0) / data.departments.length) : 0;

  return (
    <div className={page}>
      <PageHeader title={t('insights.company.title')} description={t('insights.company.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('insights.company.score'), value: f.number(avg), sub: t('insights.company.scoreSub') },
          {
            label: t('dashboard.kpi.revenue'),
            value: data ? money(data.kpis.revenue.value) : '–',
            to: '/finance/invoices'
          },
          {
            label: t('dashboard.kpi.profit'),
            value: data ? money(data.kpis.profit.value) : '–',
            to: '/finance/reports'
          },
          {
            label: t('dashboard.kpi.openProjects'),
            value: data ? f.number(data.kpis.openProjects.value) : '–',
            to: '/projects?status=open'
          }
        ]}
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading || !data ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <PerformanceChart data={data} />
          </div>
          <DepartmentScorecards data={data} />
          <DepartmentRiskReport departments={data.departments} />
          <BudgetReportCard />
          <EmployeePerformance data={data} />
        </>
      )}
    </div>
  );
}

/* ---------- report builder ---------- */

type Row = Record<string, string | number>;

interface Source {
  id: string;
  fields: string[];
  rows: (l: (v: { en: string; ar: string } | undefined) => string, d: SourceData) => Row[];
}

interface SourceData {
  invoices: Invoice[];
  payments: Payment[];
  projects: Project[];
  deals: Deal[];
  tickets: Ticket[];
  amcContracts: AmcContract[];
  inventory: InventoryItem[];
  employees: Employee[];
  clientById: (id: string) => Client | undefined;
  employeeById: (id: string) => Employee | undefined;
}

const sources: Source[] = [
  {
    id: 'invoices',
    fields: ['code', 'client', 'kind', 'status', 'net', 'paid', 'month'],
    rows: (l, d) =>
      d.invoices.map((i) => ({
        code: i.code,
        client: l(d.clientById(i.clientId)?.name),
        kind: i.kind,
        status: i.status,
        net: Math.round(i.net),
        paid: Math.round(i.paid),
        month: i.issueDate.slice(0, 7)
      }))
  },
  {
    id: 'payments',
    fields: ['code', 'direction', 'method', 'status', 'amount', 'month'],
    rows: (_l, d) =>
      d.payments.map((p) => ({
        code: p.code,
        direction: p.direction,
        method: p.method,
        status: p.status,
        amount: Math.round(p.amount),
        month: p.date.slice(0, 7)
      }))
  },
  {
    id: 'projects',
    fields: ['code', 'client', 'projectType', 'status', 'health', 'value', 'progress'],
    rows: (l, d) =>
      d.projects.map((p) => ({
        code: p.code,
        client: l(d.clientById(p.clientId)?.name),
        projectType: p.projectType ?? '',
        status: p.status,
        health: p.health,
        value: Math.round(p.value),
        progress: projectProgress(p)
      }))
  },
  {
    id: 'deals',
    fields: ['code', 'client', 'stage', 'owner', 'value'],
    rows: (l, data) =>
      data.deals.map((d) => ({
        code: d.code,
        client: l(data.clientById(d.clientId)?.name),
        stage: d.stage,
        owner: l(data.employeeById(d.ownerId)?.name),
        value: Math.round(d.value)
      }))
  },
  {
    id: 'tickets',
    fields: ['code', 'client', 'kind', 'priority', 'status', 'month'],
    rows: (l, d) =>
      d.tickets.map((x) => ({
        code: x.code,
        client: l(d.clientById(x.clientId)?.name),
        kind: x.kind,
        priority: x.priority,
        status: x.status,
        month: x.openedAt.slice(0, 7)
      }))
  },
  {
    id: 'amc',
    fields: ['code', 'client', 'visits', 'value'],
    rows: (l, d) =>
      d.amcContracts.map((a) => ({
        code: a.code,
        client: l(d.clientById(a.clientId)?.name),
        visits: a.visitsPerYear,
        value: Math.round(a.value)
      }))
  },
  {
    id: 'inventory',
    fields: ['code', 'brand', 'system', 'stock', 'value'],
    rows: (_l, d) =>
      d.inventory.map((i) => ({
        code: i.sku,
        brand: i.brand,
        system: i.system,
        stock: totalStock(i),
        value: totalStock(i) * i.unitCost
      }))
  },
  {
    id: 'employees',
    fields: ['code', 'name', 'dept', 'branch'],
    rows: (l, d) => d.employees.map((e) => ({ code: e.id, name: l(e.name), dept: e.dept, branch: e.branch }))
  }
];

const noReports: SavedReport[] = [];

export function ReportBuilderPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const [moduleId, setModuleId] = useState('invoices');
  const source = sources.find((s) => s.id === moduleId) ?? sources[0];
  const [fields, setFields] = useState<string[]>(source.fields.slice(0, 4));
  const [filterField, setFilterField] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const [chart, setChart] = useState<SavedReport['chart']>('bar');
  const [name, setName] = useState('');
  const { data: saved = noReports } = useQuery({
    queryKey: savedReportKeys.list(),
    queryFn: ({ signal }) => insightsRepository.listReports(undefined, signal)
  });
  const saveReport = useCommand(insightsRepository.saveReport);
  const updateReport = useCommand(insightsRepository.updateReport);
  const deleteReport = useCommand(insightsRepository.deleteReport);
  /** The saved report being edited, if one was opened from the list. */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SavedReport | null>(null);
  const { role } = usePermission();
  const mayManage = mayCall(role, 'insights', 'saveReport', false);
  const noManage = mayManage ? undefined : t('common.noPermission');
  const invoices = useInvoiceList();
  const payments = usePaymentList();
  const projects = useProjectList();
  const deals = useDealList();
  const tickets = useTicketList();
  const amcContracts = useAmcList();
  const inventory = useInventoryList();
  const employees = useEmployeeList();
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const label = (k: string) => t(`insights.field.${k}`);

  const pickModule = (id: string) => {
    const next = sources.find((s) => s.id === id) ?? sources[0];
    setModuleId(id);
    setFields(next.fields.slice(0, 4));
    setFilterField('');
    setFilterValue('');
    setGroupBy('');
  };

  const all = useMemo(
    () =>
      source.rows(f.l, {
        invoices,
        payments,
        projects,
        deals,
        tickets,
        amcContracts,
        inventory,
        employees,
        clientById,
        employeeById
      }),
    [
      source,
      f,
      invoices,
      payments,
      projects,
      deals,
      tickets,
      amcContracts,
      inventory,
      employees,
      clientById,
      employeeById
    ]
  );
  const filtered = useMemo(
    () =>
      filterField && filterValue
        ? all.filter((r) => String(r[filterField]).toLowerCase().includes(filterValue.toLowerCase()))
        : all,
    [all, filterField, filterValue]
  );
  const numeric = useMemo(() => source.fields.filter((k) => typeof all[0]?.[k] === 'number'), [source, all]);

  const grouped = useMemo(() => {
    if (!groupBy) return [];
    const map = new Map<string, Row>();
    filtered.forEach((r) => {
      const key = String(r[groupBy]);
      const row = map.get(key) ?? { [groupBy]: key, count: 0, ...Object.fromEntries(numeric.map((n) => [n, 0])) };
      row.count = Number(row.count) + 1;
      numeric.forEach((n) => {
        row[n] = Number(row[n]) + Number(r[n]);
      });
      map.set(key, row);
    });
    return [...map.values()];
  }, [filtered, groupBy, numeric]);

  const headers = groupBy ? [groupBy, 'count', ...numeric.filter((n) => n !== groupBy)] : fields;
  const table = groupBy ? grouped : filtered;
  const metric = numeric[0] ?? 'count';
  const points = grouped.slice(0, 12).map((r) => ({ name: String(r[groupBy]).slice(0, 16), value: Number(r[metric]) }));
  const money = (v: number) => f.number(v, { notation: 'compact' });
  const title = name || t(`insights.module.${moduleId}`);
  const out = {
    name: 'report',
    title,
    rtl: f.isRtl,
    headers: headers.map((h) => (h === 'count' ? t('insights.count') : label(h))),
    rows: table.map((r) => headers.map((h) => r[h] ?? ''))
  };

  const load = (r: SavedReport) => {
    setModuleId(r.module);
    setFields(r.fields);
    setFilterField(r.filterField);
    setFilterValue(r.filterValue);
    setGroupBy(r.groupBy);
    setChart(r.chart);
    setName(r.name);
    setLoadedId(r.id);
  };

  const layout = () => ({ name: title, module: moduleId, fields, filterField, filterValue, groupBy, chart });
  /** Saves a new report, or with `asNew` false changes the one that was opened. */
  const save = (asNew: boolean) => {
    if (loadedId && !asNew) {
      updateReport.mutate(
        { id: loadedId, ...layout() },
        {
          onSuccess: () => toast.success(t('insights.updatedReport')),
          onError: (error) => toast.error(errorText(t, error))
        }
      );
      return;
    }
    saveReport.mutate(
      { id: `rp-${Date.now()}`, ...layout() },
      {
        onSuccess: (report) => {
          toast.success(t('insights.saved'));
          setLoadedId(report.id);
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };

  return (
    <div className={page}>
      <PageHeader
        title={t('insights.builder.title')}
        description={t('insights.builder.subtitle')}
        actions={
          <>
            {loadedId && (
              <Button size="sm" disabledReason={noManage} onClick={() => save(true)}>
                {t('insights.saveAsNew')}
              </Button>
            )}
            <Button
              size="sm"
              icon={<BookmarkIcon />}
              disabledReason={noManage}
              loading={saveReport.isPending || updateReport.isPending}
              onClick={() => save(false)}
            >
              {loadedId ? t('insights.updateReport') : t('insights.save')}
            </Button>
            <Button size="sm" icon={<DownloadIcon />} onClick={() => exportXlsx(out)}>
              Excel
            </Button>
            <Button size="sm" icon={<PrinterIcon />} onClick={() => printTable(out)}>
              PDF
            </Button>
          </>
        }
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('insights.deleteReport', { name: deleting?.name ?? '' })}
        description={t('insights.deleteReportBody')}
        confirmLabel={t('insights.delete')}
        onConfirm={() =>
          deleting &&
          deleteReport.mutate(
            { id: deleting.id },
            {
              onSuccess: () => {
                toast.success(t('insights.deletedReport'));
                if (deleting.id === loadedId) setLoadedId(null);
                setDeleting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="space-y-4 p-4">
          <Field label={t('insights.name')} htmlFor="rb-name">
            <Input id="rb-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('insights.moduleLabel')} htmlFor="rb-module">
            <Select id="rb-module" value={moduleId} onChange={(e) => pickModule(e.target.value)}>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {t(`insights.module.${s.id}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('insights.fields')}>
            <div className="flex flex-wrap gap-1.5">
              {source.fields.map((k) => {
                const on = fields.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFields((v) => (on ? v.filter((x) => x !== k) : [...v, k]))}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-xs font-medium',
                      on
                        ? 'border-accent/40 bg-primary-soft text-accent'
                        : 'border-line text-fg-muted hover:bg-surface-2'
                    )}
                  >
                    {label(k)}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label={t('insights.filter')} htmlFor="rb-filter">
            <Select id="rb-filter" value={filterField} onChange={(e) => setFilterField(e.target.value)}>
              <option value="">{t('insights.none')}</option>
              {source.fields.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </Select>
          </Field>
          {filterField && (
            <Input
              aria-label={t('insights.contains')}
              placeholder={t('insights.contains')}
              value={filterValue}
              onChange={(e) => setFilterValue(e.target.value)}
            />
          )}
          <Field label={t('insights.group')} htmlFor="rb-group">
            <Select id="rb-group" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              <option value="">{t('insights.none')}</option>
              {source.fields.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('insights.chart')} htmlFor="rb-chart">
            <Select id="rb-chart" value={chart} onChange={(e) => setChart(e.target.value as SavedReport['chart'])}>
              {(['table', 'bar', 'line', 'pie'] as const).map((c) => (
                <option key={c} value={c}>
                  {t(`insights.type.${c}`)}
                </option>
              ))}
            </Select>
          </Field>
          {saved.length > 0 && (
            <div>
              <p className="mb-1 text-xs text-fg-subtle">{t('insights.savedList')}</p>
              <ul className="space-y-1 text-[13px]">
                {saved.map((r) => (
                  <li key={r.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-current={r.id === loadedId || undefined}
                      className={cn(
                        'min-w-0 flex-1 truncate rounded px-2 py-1 text-start hover:bg-surface-2',
                        r.id === loadedId && 'bg-primary-soft text-accent'
                      )}
                      onClick={() => load(r)}
                    >
                      {r.name}
                    </button>
                    <Button
                      size="iconSm"
                      variant="ghost"
                      aria-label={t('insights.deleteReport', { name: r.name })}
                      disabledReason={noManage}
                      onClick={() => setDeleting(r)}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <div className="min-w-0 space-y-4">
          {groupBy && chart !== 'table' && points.length > 0 && (
            <Card>
              <CardHeader
                title={title}
                subtitle={t('insights.by', {
                  metric: metric === 'count' ? t('insights.count') : label(metric),
                  group: label(groupBy)
                })}
              />
              {chart === 'bar' && <SimpleBarChart data={points} format={money} label={label(metric)} />}
              {chart === 'line' && <SimpleLineChart data={points} format={money} label={label(metric)} />}
              {chart === 'pie' && <SimplePieChart data={points} format={money} />}
            </Card>
          )}
          <Card className="overflow-x-auto">
            {table.length === 0 ? (
              <EmptyState icon={ChartColumnIcon} title={t('insights.empty')} />
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr>
                    {out.headers.map((h) => (
                      <th
                        key={h}
                        scope="col"
                        className="h-9 whitespace-nowrap border-b border-line bg-surface-2/60 px-3 text-start text-xs font-medium text-fg-subtle"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {out.rows.slice(0, 50).map((r, i) => (
                    <tr key={i}>
                      {r.map((v, k) => (
                        <td key={k} className="h-10 whitespace-nowrap border-b border-line px-3 tabular-nums">
                          {typeof v === 'number' ? f.number(v) : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="px-3 py-2 text-xs text-fg-subtle">{t('insights.rows', { n: f.number(table.length) })}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ---------- audit log ---------- */

type AuditTab = 'changes' | 'dataAccess' | 'holds';

export function AuditLogPage() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const [tab, setTab] = useState<AuditTab>('changes');
  // 08 Event integrity: the sensitive reads and exports, and the legal holds, each on its own tab.
  const tabs: { id: AuditTab; label: string }[] = [
    { id: 'changes', label: t('insights.audit.tab.changes') },
    ...(mayCall(role, 'insights', 'dataAccessLog', true)
      ? [{ id: 'dataAccess' as const, label: t('insights.dataAccess.title') }]
      : []),
    ...(mayCall(role, 'security', 'listLegalHolds', true)
      ? [{ id: 'holds' as const, label: t('security.hold.title') }]
      : [])
  ];
  return (
    <div className={page}>
      <PageHeader title={t('insights.audit.title')} description={t('insights.audit.subtitle')} />
      {tabs.length > 1 && <Tabs<AuditTab> value={tab} onChange={setTab} tabs={tabs} />}
      {tab === 'changes' && <AuditLogTable />}
      {tab === 'dataAccess' && <DataAccessTable />}
      {tab === 'holds' && <LegalHoldsPanel />}
    </div>
  );
}
