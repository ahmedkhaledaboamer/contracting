import { useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { FileCheckIcon, PlaneIcon, WalletIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { DeptId } from '../../../types/domain';
import type { PayrollPaymentMethod } from '../../../types/backoffice';
import { departmentById, departments } from '../../../config/departments';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useEmployeeById, useSettings } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import {
  expiryBucketFilters,
  parseHrReportsSearch,
  type HrReportTab,
  type HrReportsSearch
} from '../../../lib/drilldownSearch';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SimpleLineChart } from '../../../components/ui/SimpleBarChart';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useEmployeeDocs, useEmployees, useLeave, usePayrollCost, useProfiles } from '../../backoffice/api';
import { employeeDocumentLink } from '../documentAlerts';
import {
  documentExpiryRows,
  leaveBalanceRows,
  leaveTotalsByDept,
  payrollMonthTotals,
  type DocumentExpiryRow,
  type ExpiryBucket,
  type LeaveBalanceRow,
  type LeaveDeptTotal,
  type PayrollCostRow
} from '../hrReports';
import { useLeaveTypes } from '../timeUi';

const methods: PayrollPaymentMethod[] = ['wps', 'bank', 'manual'];
const bucketTone: Record<ExpiryBucket, Tone> = {
  expired: 'danger',
  within7: 'danger',
  within15: 'warning',
  within30: 'info',
  ok: 'success'
};

type Update = (patch: Partial<HrReportsSearch>) => void;

/**
 * HR reports (proposal p.15). The HR Manager sees all three. CEO / GM see leave balances and payroll cost totals per
 * department only: salary lines per person, payslips and employee documents stay HR only.
 */
export function HrReportsPage() {
  const { t } = useTranslation();
  const { withBalance, nameOf: typeName } = useLeaveTypes();
  const f = useFormat();
  const { role } = usePermission();
  const isHr = role === 'hrManager';
  const { search, update, remove, clear } = useDrilldownSearch(parseHrReportsSearch);
  const tabs: HrReportTab[] = isHr ? ['leave', 'payroll', 'documents'] : ['leave', 'payroll'];
  const tab: HrReportTab = search.tab && tabs.includes(search.tab) ? search.tab : 'leave';

  const chips: FilterChip[] = [
    search.dept && {
      key: 'dept',
      label: t('hrRep.dept'),
      value: f.l(departmentById[search.dept as DeptId]?.label) || search.dept
    },
    search.type && { key: 'type', label: t('hr.leave.type'), value: typeName(search.type) },
    search.bucket && { key: 'bucket', label: t('hrRep.col.bucket'), value: t(`hrRep.bucket.${search.bucket}`) }
  ].filter((chip): chip is FilterChip => Boolean(chip));

  return (
    <div className={page}>
      <PageHeader title={t('hrRep.title')} description={isHr ? t('hrRep.subtitle') : t('hrRep.subtitleExec')} />
      <Tabs
        tabs={tabs.map((id) => ({ id, label: t(`hrRep.tabs.${id}`) }))}
        value={tab}
        onChange={(id) => update({ tab: id === 'leave' ? undefined : id, type: undefined, bucket: undefined })}
      />
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-fg-subtle">
          {t('hrRep.dept')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.dept ?? ''}
            onChange={(e) => update({ dept: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {f.l(d.label)}
              </option>
            ))}
          </Select>
        </label>
        {tab === 'leave' && (
          <label className="text-xs text-fg-subtle">
            {t('hr.leave.type')}
            <Select
              className="mt-1 h-8 w-36 text-xs"
              value={search.type ?? ''}
              onChange={(e) => update({ type: (e.target.value || undefined) as HrReportsSearch['type'] })}
            >
              <option value="">{t('drill.all')}</option>
              {withBalance.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
        )}
        {tab === 'documents' && (
          <label className="text-xs text-fg-subtle">
            {t('hrRep.col.bucket')}
            <Select
              className="mt-1 h-8 w-40 text-xs"
              value={search.bucket ?? ''}
              onChange={(e) => update({ bucket: (e.target.value || undefined) as HrReportsSearch['bucket'] })}
            >
              <option value="">{t('drill.all')}</option>
              {expiryBucketFilters.map((bucket) => (
                <option key={bucket} value={bucket}>
                  {t(`hrRep.bucket.${bucket}`)}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof HrReportsSearch)} onClear={clear} />

      {tab === 'leave' && <LeaveBalancesReport search={search} update={update} />}
      {tab === 'payroll' && <PayrollCostReport search={search} update={update} canOpenRun={isHr} />}
      {tab === 'documents' && isHr && <DocumentExpiryReport search={search} update={update} />}
    </div>
  );
}

function LeaveBalancesReport({ search, update }: { search: HrReportsSearch; update: Update }) {
  const { t } = useTranslation();
  const { types: leaveTypes, nameOf: typeName } = useLeaveTypes();
  const f = useFormat();
  const { can } = usePermission();
  const navigate = useNavigate();
  const employeeById = useEmployeeById();
  const employees = useEmployees();
  const profiles = useProfiles();
  const leave = useLeave();
  const isLoading = employees.isLoading || profiles.isLoading || leave.isLoading;
  const isError = employees.isError || profiles.isError || leave.isError;

  const all = useMemo(
    () =>
      leaveBalanceRows(
        employees.data ?? [],
        profiles.data ?? [],
        leave.data ?? [],
        new Date(currentTime()),
        leaveTypes
      ),
    [employees.data, profiles.data, leave.data, leaveTypes]
  );
  const rows = useMemo(
    () => all.filter((r) => (!search.dept || r.dept === search.dept) && (!search.type || r.type === search.type)),
    [all, search.dept, search.type]
  );
  const totals = useMemo(() => leaveTotalsByDept(rows), [rows]);
  const sum = (key: 'taken' | 'pending' | 'remaining' | 'carriedOver') => rows.reduce((s, r) => s + r[key], 0);

  const k = useColumnKit<LeaveBalanceRow>();
  const columns = useMemo<ColumnDef<LeaveBalanceRow>[]>(
    () => [
      {
        ...k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
        cell: ({ row }) => (
          <Link
            to="/hr/employees/$employeeId"
            params={{ employeeId: row.original.employeeId }}
            onClick={(e) => e.stopPropagation()}
            className="text-accent hover:underline"
          >
            {f.l(employeeById(row.original.employeeId)?.name)}
          </Link>
        )
      },
      k.label(
        'dept',
        t('hrRep.dept'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept]?.label)
      ),
      k.label(
        'type',
        t('hr.leave.type'),
        (r) => r.type,
        (r) => typeName(r.type)
      ),
      k.number('entitlement', t('hrRep.col.entitlement'), (r) => r.entitlement),
      k.number('carriedOver', t('hrRep.col.carriedOver'), (r) => r.carriedOver),
      k.number('taken', t('hrRep.col.taken'), (r) => r.taken),
      k.number('pending', t('hrRep.col.pending'), (r) => r.pending),
      k.number('remaining', t('hrRep.col.remaining'), (r) => r.remaining),
      k.number('available', t('hrRep.col.available'), (r) => r.available)
    ],
    [k, t, f, employeeById, typeName]
  );

  const kt = useColumnKit<LeaveDeptTotal>();
  const totalColumns = useMemo<ColumnDef<LeaveDeptTotal>[]>(
    () => [
      kt.label(
        'dept',
        t('hrRep.dept'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept]?.label)
      ),
      kt.label(
        'type',
        t('hr.leave.type'),
        (r) => r.type,
        (r) => typeName(r.type)
      ),
      kt.number('employees', t('hrRep.col.employees'), (r) => r.employees),
      kt.number('entitlement', t('hrRep.col.entitlement'), (r) => r.entitlement),
      kt.number('carriedOver', t('hrRep.col.carriedOver'), (r) => r.carriedOver),
      kt.number('taken', t('hrRep.col.taken'), (r) => r.taken),
      kt.number('pending', t('hrRep.col.pending'), (r) => r.pending),
      kt.number('remaining', t('hrRep.col.remaining'), (r) => r.remaining)
    ],
    [kt, t, f, typeName]
  );

  return (
    <>
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('hrRep.col.taken'), value: f.number(sum('taken')) },
          { label: t('hrRep.col.pending'), value: f.number(sum('pending')) },
          { label: t('hrRep.col.remaining'), value: f.number(sum('remaining')) },
          { label: t('hrRep.col.carriedOver'), value: f.number(sum('carriedOver')) }
        ]}
      />
      <p className="text-xs text-fg-subtle">{t('hrRep.leaveNote')}</p>
      <Card>
        <CardHeader title={t('hrRep.byDept')} />
        <DataTable<LeaveDeptTotal>
          flush
          data={totals}
          columns={totalColumns}
          getRowId={(r) => `${r.dept}-${r.type}`}
          isLoading={isLoading}
          isError={isError}
          exportName="leave-balances-by-department"
          exportTitle={t('hrRep.tabs.leave')}
          canExport={can('hr', 'export')}
          onRowClick={(r) => update({ dept: r.dept, type: r.type })}
          pageSize={10}
          emptyState={<EmptyState icon={PlaneIcon} title={t('hrRep.empty')} />}
        />
      </Card>
      <DataTable<LeaveBalanceRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => {
          void employees.refetch();
          void profiles.refetch();
          void leave.refetch();
        }}
        exportName="leave-balances"
        exportTitle={t('hrRep.tabs.leave')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        // The employee's leave tab: balances and every request.
        onRowClick={(r) =>
          void navigate({
            to: '/hr/employees/$employeeId',
            params: { employeeId: r.employeeId },
            search: { tab: 'leaves' } as never
          })
        }
        emptyState={<EmptyState icon={PlaneIcon} title={t('hrRep.empty')} />}
      />
    </>
  );
}

function PayrollCostReport({
  search,
  update,
  canOpenRun
}: {
  search: HrReportsSearch;
  update: Update;
  canOpenRun: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = usePayrollCost();
  const rows = useMemo(() => (data ?? []).filter((r) => !search.dept || r.dept === search.dept), [data, search.dept]);
  const months = useMemo(() => payrollMonthTotals(rows), [rows]);
  const latest = months[months.length - 1];
  const monthLabel = (month: string) => f.dateWith(`${month}-01`, { month: 'short', year: 'numeric' });
  const openRun = (runId: string) => void navigate({ to: '/finance/payroll', search: { run: runId } });

  const k = useColumnKit<PayrollCostRow>();
  const columns = useMemo<ColumnDef<PayrollCostRow>[]>(
    () => [
      {
        id: 'month',
        accessorFn: (r) => r.month,
        header: t('hrRep.col.month'),
        meta: { label: t('hrRep.col.month') },
        cell: ({ row }) =>
          canOpenRun ? (
            <Link
              to="/finance/payroll"
              search={{ run: row.original.runId }}
              onClick={(e) => e.stopPropagation()}
              className="text-accent hover:underline"
            >
              {row.original.month}
            </Link>
          ) : (
            <span className="text-fg-muted">{row.original.month}</span>
          )
      },
      k.label(
        'dept',
        t('hrRep.dept'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept]?.label)
      ),
      k.status('runStatus', t('hrRep.col.runStatus'), (r) => r.runStatus),
      k.number('headcount', t('hrRep.col.headcount'), (r) => r.headcount),
      k.money('gross', t('hrRep.col.gross'), (r) => r.gross),
      k.money('allowances', t('finance.payroll.allowances'), (r) => r.allowances),
      k.money('overtime', t('finance.payroll.overtime'), (r) => r.overtime),
      k.money('deductions', t('finance.payroll.deductions'), (r) => r.deductions),
      k.money('net', t('finance.payroll.net'), (r) => r.net),
      ...methods.map((m) => k.money(`method-${m}`, t(`finance.payroll.method.${m}`), (r) => r.byMethod[m]))
    ],
    [k, t, f, canOpenRun]
  );

  return (
    <>
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('hrRep.tiles.latestNet'),
            value: latest ? f.money(latest.net, { compact: true }) : '—',
            sub: latest ? monthLabel(latest.month) : undefined
          },
          { label: t('hrRep.col.gross'), value: latest ? f.money(latest.gross, { compact: true }) : '—' },
          {
            label: t('finance.payroll.deductions'),
            value: latest ? f.money(latest.deductions, { compact: true }) : '—'
          },
          { label: t('hrRep.col.headcount'), value: latest ? f.number(latest.headcount) : '—' }
        ]}
      />
      <p className="text-xs text-fg-subtle">{t('hrRep.payrollNote')}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('hrRep.trend')} />
          <SimpleLineChart
            data={months.map((m) => ({ name: monthLabel(m.month), value: m.net }))}
            format={(v) => f.money(v, { compact: true })}
            label={t('finance.payroll.net')}
          />
        </Card>
        <Card>
          <CardHeader title={t('hrRep.methodSplit')} />
          <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
            {months
              .slice()
              .reverse()
              .map((m) => (
                <li key={m.month} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  {canOpenRun ? (
                    <button type="button" className="text-accent hover:underline" onClick={() => openRun(m.runId)}>
                      {monthLabel(m.month)}
                    </button>
                  ) : (
                    <span>{monthLabel(m.month)}</span>
                  )}
                  <span className="flex flex-wrap gap-3 text-xs text-fg-muted">
                    {methods.map((method) => (
                      <span key={method}>
                        {t(`finance.payroll.method.${method}`)}:{' '}
                        <span className="font-semibold tabular-nums text-fg">
                          {f.money(m.byMethod[method], { compact: true })}
                        </span>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      </div>
      <DataTable<PayrollCostRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        initialSorting={[{ id: 'month', desc: true }]}
        exportName="payroll-cost"
        exportTitle={t('hrRep.tabs.payroll')}
        canExport={can('hr', 'export')}
        // Opens the payroll run behind the row; without access to payroll, narrows the report to the department.
        onRowClick={(r) => (canOpenRun ? openRun(r.runId) : update({ dept: r.dept }))}
        emptyState={<EmptyState icon={WalletIcon} title={t('hrRep.empty')} />}
      />
    </>
  );
}

function DocumentExpiryReport({ search, update }: { search: HrReportsSearch; update: Update }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const navigate = useNavigate();
  const employees = useEmployees();
  const { data, isLoading, isError, refetch } = useEmployeeDocs();
  const deptOf = useMemo(() => {
    const byId = new Map((employees.data ?? []).map((e) => [e.id, e.dept]));
    return (id: string) => byId.get(id);
  }, [employees.data]);
  const stages = useSettings().automation.documentExpiryDays;
  const all = useMemo(
    () => documentExpiryRows(data ?? [], new Date(currentTime()), deptOf, stages),
    [data, deptOf, stages]
  );
  const inDept = useMemo(() => all.filter((r) => !search.dept || r.dept === search.dept), [all, search.dept]);
  const rows = useMemo(
    () => inDept.filter((r) => !search.bucket || r.bucket === search.bucket),
    [inDept, search.bucket]
  );
  const count = (bucket: ExpiryBucket) => inDept.filter((r) => r.bucket === bucket).length;

  const k = useColumnKit<DocumentExpiryRow>();
  const columns = useMemo<ColumnDef<DocumentExpiryRow>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.label(
        'dept',
        t('hrRep.dept'),
        (r) => r.dept ?? '',
        (r) => (r.dept ? f.l(departmentById[r.dept]?.label) : '—')
      ),
      k.label(
        'kind',
        t('hr.doc.kind'),
        (r) => r.kind,
        (r) => t(`hr.doc.${r.kind}`)
      ),
      k.code(t('hr.doc.number'), (r) => r.number),
      k.date('expiry', t('hr.doc.expiry'), (r) => r.expiry),
      k.number('daysLeft', t('hrRep.col.daysLeft'), (r) => r.daysLeft),
      {
        id: 'bucket',
        accessorFn: (r) => r.bucket,
        filterFn: 'equalsString',
        header: t('hrRep.col.bucket'),
        meta: { label: t('hrRep.col.bucket'), exportValue: (r) => t(`hrRep.bucket.${r.bucket}`) },
        cell: ({ row }) => (
          <Badge tone={bucketTone[row.original.bucket]} dot>
            {t(`hrRep.bucket.${row.original.bucket}`)}
          </Badge>
        )
      },
      {
        id: 'alerts',
        accessorFn: (r) => r.alertsSent.length,
        header: t('hrRep.col.alerts'),
        meta: {
          label: t('hrRep.col.alerts'),
          exportValue: (r) => r.alertsSent.map((s) => t(`hrRep.stage.d${s}`)).join(', ')
        },
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">
            {row.original.alertsSent.length
              ? row.original.alertsSent.map((s) => t(`hrRep.stage.d${s}`)).join(' · ')
              : t('hrRep.noAlerts')}
          </span>
        )
      }
    ],
    [k, t, f]
  );

  return (
    <>
      <StatTiles
        isLoading={isLoading}
        tiles={expiryBucketFilters.map((bucket) => ({
          label: t(`hrRep.bucket.${bucket}`),
          value: f.number(count(bucket))
        }))}
      />
      <div className="flex flex-wrap gap-2">
        {expiryBucketFilters.map((bucket) => (
          <button
            key={bucket}
            type="button"
            aria-pressed={search.bucket === bucket}
            onClick={() => update({ bucket: search.bucket === bucket ? undefined : bucket })}
          >
            <Badge tone={search.bucket === bucket ? bucketTone[bucket] : 'neutral'}>
              {t(`hrRep.bucket.${bucket}`)} · {f.number(count(bucket))}
            </Badge>
          </button>
        ))}
      </div>
      <p className="text-xs text-fg-subtle">{t('hrRep.documentsNote')}</p>
      <DataTable<DocumentExpiryRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading || employees.isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        initialSorting={[{ id: 'daysLeft', desc: false }]}
        exportName="document-expiry"
        exportTitle={t('hrRep.tabs.documents')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        filters={[
          {
            columnId: 'kind',
            label: t('hr.doc.kind'),
            options: ['residency', 'nationalId', 'passport', 'labourCard', 'contract', 'offerLetter'].map((v) => ({
              value: v,
              label: t(`hr.doc.${v}`)
            }))
          }
        ]}
        onRowClick={(r) => void navigate({ href: employeeDocumentLink(r.id) })}
        emptyState={<EmptyState icon={FileCheckIcon} title={t('hrRep.empty')} />}
      />
    </>
  );
}
