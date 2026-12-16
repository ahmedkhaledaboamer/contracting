import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckCircle2Icon, TriangleAlertIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type {
  CashFlowRow,
  JournalEntry,
  LedgerRow,
  RevenuePolicy,
  StatementSection,
  TrialBalanceRow
} from '../../../types/accounting';
import { revenuePolicies } from '../../../types/accounting';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useProjectCode, useProjectList } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { accountingRepository } from '../repository';
import { ComparisonView, CostCentreView, CustomerStatementView } from '../components/ManagementReports';
import { BudgetView } from '../components/BudgetView';
import { useFixedList } from '../../../hooks/useFixedLists';
import type { ProfitAndLoss } from '../../../types/accounting';
import { trnFormSchema } from '../schemas';
import {
  useAccounts,
  useAccountingSettings,
  useBalanceSheet,
  useCanPost,
  useCashFlow,
  useEntries,
  useLedger,
  useProfitability,
  useProfitAndLoss,
  useCorporateTax,
  useTrialBalance,
  useVatReturn
} from '../api';
import { CORPORATE_TAX, taxPeriods } from '../corporateTax';
import { useCompanyProfile } from '../../settings/useCompanyProfile';
import { currentTime } from '../../../lib/dates';
import { businessDay } from '../../../utils/periods';
import { BooksFilters, BooksGuard, ExportButtons, SourceLink } from '../components/BooksShared';
import { defaultFilter, useAed, useAedColumn, type BooksFilter } from '../components/booksFormat';
import { EntryDialog } from '../components/EntryDialog';
import { BookOpenIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { RecordDetails } from '../../../components/ui/RecordDetails';

const entryId = (e: JournalEntry) => e.id;
const entryCode = (e: JournalEntry) => [e.code];

/** The journal entry a ledger row opens: `?open=<entry id or code>`. */
function useOpenEntry() {
  const entries = useEntries();
  const opened = useOpenRecord(entries.data, entryId, { keys: entryCode });
  const [, setOpen] = useRecordParam();
  return { id: opened.record?.id ?? null, close: opened.close, open: setOpen };
}

/* ---------- General ledger ---------- */

export function LedgerPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const k = useColumnKit<LedgerRow>();
  const amount = useAedColumn();
  const projectCode = useProjectCode();
  const accounts = useAccounts();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  // `?account=` picks the account (from the chart of accounts or the trial balance).
  const [accountParam, setAccountParam] = useRecordParam('account');
  const accountId = accountParam ?? 'acc-1110';
  const setAccountId = (id: string) => setAccountParam(id);
  const entry = useOpenEntry();
  const { data, isLoading, isError, refetch } = useLedger({ ...filter, accountId });
  const postable = (accounts.data ?? []).filter((a) => !a.isHeader);

  const columns = useMemo<ColumnDef<LedgerRow>[]>(
    () => [
      k.date('date', t('acct.je.date'), (r) => r.date),
      k.code(t('acct.code'), (r) => r.entryCode, 'entry'),
      k.text('reference', t('acct.je.reference'), (r) => r.reference),
      k.text('memo', t('acct.je.memo'), (r) => r.memo, true),
      {
        id: 'source',
        accessorFn: (r) => r.sourceCode ?? '',
        header: t('acct.je.sourceDoc'),
        meta: { label: t('acct.je.sourceDoc') },
        cell: ({ row }) => <SourceLink entry={row.original} />
      },
      k.code(t('acct.project'), (r) => (r.projectId ? projectCode(r.projectId) : ''), 'project'),
      amount<LedgerRow>('debit', t('acct.debit'), (r) => r.debit, true),
      amount<LedgerRow>('credit', t('acct.credit'), (r) => r.credit, true),
      amount<LedgerRow>('balance', t('acct.balance'), (r) => r.balance)
    ],
    [k, t, amount, projectCode]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.ledger.title')}
        description={t('acct.ledger.subtitle')}
        actions={
          <Select
            aria-label={t('acct.account')}
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="h-8 min-w-64 text-[13px]"
          >
            {postable.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {f.l(a.name)}
              </option>
            ))}
          </Select>
        }
      />
      <BooksFilters value={filter} onChange={setFilter} />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <StatTiles
              tiles={[
                { label: t('acct.opening'), value: aed(data.opening), sub: f.date(filter.from) },
                { label: t('acct.debit'), value: aed(data.rows.reduce((s, r) => s + r.debit, 0)) },
                { label: t('acct.credit'), value: aed(data.rows.reduce((s, r) => s + r.credit, 0)) },
                { label: t('acct.closing'), value: aed(data.closing), sub: f.date(filter.to) }
              ]}
            />
            <DataTable<LedgerRow>
              data={data.rows}
              columns={columns}
              getRowId={(r) => r.lineId}
              onRowClick={(r) => entry.open(r.entryId)}
              emptyState={
                <EmptyState
                  icon={BookOpenIcon}
                  title={t('acct.ledger.emptyTitle')}
                  description={t('acct.currencyNote')}
                />
              }
              exportName={`ledger-${data.account.code}`}
              exportTitle={`${t('acct.ledger.title')} · ${data.account.code} ${f.l(data.account.name)}`}
              pageSize={50}
            />
            <p className="text-xs text-fg-subtle">{t('acct.currencyNote')}</p>
          </>
        )}
      </BooksGuard>
      <EntryDialog entryId={entry.id} onClose={entry.close} onOpen={entry.open} />
    </div>
  );
}

/* ---------- Trial balance ---------- */

const tbRowId = (r: { accountId: string }) => r.accountId;
const tbRowCode = (r: { code: string }) => [r.code];

type TbRow = TrialBalanceRow & { closingDebit: number; closingCredit: number };

export function TrialBalancePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const k = useColumnKit<TbRow>();
  const amount = useAedColumn();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const { data, isLoading, isError, refetch } = useTrialBalance(filter);
  const rows = useMemo<TbRow[]>(
    () =>
      (data?.rows ?? []).map((r) => ({
        ...r,
        closingDebit: Math.max(r.closing, 0),
        closingCredit: Math.max(-r.closing, 0)
      })),
    [data]
  );

  const columns = useMemo<ColumnDef<TbRow>[]>(
    () => [
      k.code(t('acct.code'), (r) => r.code),
      k.text('name', t('acct.name'), (r) => f.l(r.name), true),
      k.label(
        'type',
        t('acct.type'),
        (r) => r.type,
        (r) => t(`acct.types.${r.type}`)
      ),
      amount<TbRow>('opening', t('acct.opening'), (r) => r.opening),
      amount<TbRow>('debit', t('acct.debit'), (r) => r.debit, true),
      amount<TbRow>('credit', t('acct.credit'), (r) => r.credit, true),
      amount<TbRow>('closingDebit', t('acct.tb.closingDebit'), (r) => r.closingDebit, true),
      amount<TbRow>('closingCredit', t('acct.tb.closingCredit'), (r) => r.closingCredit, true)
    ],
    [k, f, t, amount]
  );
  // `?open=<account id or code>` opens the account's figures for the period.
  const details = useOpenRecord(data ? rows : undefined, tbRowId, { keys: tbRowCode });
  const d = details.record;

  return (
    <div className={page}>
      <PageHeader title={t('acct.tb.title')} description={t('acct.tb.subtitle')} />
      <BooksFilters value={filter} onChange={setFilter} />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <BalanceCheck difference={data.difference} />
            <DataTable<TbRow>
              data={rows}
              columns={columns}
              getRowId={(r) => r.accountId}
              onRowClick={details.open}
              importEntity="trialBalance"
              exportName="trial-balance"
              exportTitle={`${t('acct.tb.title')} ${filter.from} – ${filter.to}`}
              pageSize={100}
            />
            <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm font-semibold">
              <span>{t('acct.total')}</span>
              <span className="tabular-nums">
                {t('acct.tb.closingDebit')} {aed(data.totalDebit)} · {t('acct.tb.closingCredit')}{' '}
                {aed(data.totalCredit)}
              </span>
              <span className="text-xs font-normal text-fg-subtle">
                {t('acct.tb.periodTotals', { debit: aed(data.periodDebit), credit: aed(data.periodCredit) })}
              </span>
            </Card>
          </>
        )}
      </BooksGuard>
      {d && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${d.code} · ${f.l(d.name)}`}
          subtitle={`${f.date(filter.from)} – ${f.date(filter.to)}`}
          fields={[
            { label: t('acct.type'), value: t(`acct.types.${d.type}`) },
            { label: t('acct.opening'), value: aed(d.opening) },
            { label: t('acct.debit'), value: aed(d.debit) },
            { label: t('acct.credit'), value: aed(d.credit) },
            { label: t('acct.tb.closingDebit'), value: aed(d.closingDebit) },
            { label: t('acct.tb.closingCredit'), value: aed(d.closingCredit) }
          ]}
          links={[
            { label: t('acct.ledger.title'), to: `/finance/ledger?account=${encodeURIComponent(d.accountId)}` },
            { label: t('acct.coa.title'), to: `/finance/chart-of-accounts?open=${encodeURIComponent(d.accountId)}` }
          ]}
        />
      )}
    </div>
  );
}

function BalanceCheck({ difference }: { difference: number }) {
  const { t } = useTranslation();
  const aed = useAed();
  const ok = Math.abs(difference) < 0.005;
  return (
    <p className={cn('flex items-center gap-2 text-sm font-medium', ok ? 'text-success' : 'text-danger')} role="status">
      {ok ? <CheckCircle2Icon className="size-4" /> : <TriangleAlertIcon className="size-4" />}
      {ok ? t('acct.balanced') : `${t('acct.notBalanced')} · ${t('acct.difference')} ${aed(difference)}`}
    </p>
  );
}

/* ---------- Financial statements ---------- */

function SectionCard({
  title,
  section,
  totalLabel
}: {
  title: string;
  section: StatementSection;
  totalLabel?: string;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  return (
    <Card className="overflow-hidden">
      <CardHeader title={title} />
      <dl className="divide-y divide-line text-[13px]">
        {section.rows.length === 0 && <p className="px-5 py-3 text-fg-subtle">{t('acct.fs.noLines')}</p>}
        {section.rows.map((r) => (
          <div key={r.accountId} className="flex justify-between gap-4 px-5 py-2">
            <dt>
              {/* Each statement line opens its account's ledger. */}
              <Link
                to="/finance/ledger"
                search={{ account: r.accountId }}
                className="hover:text-accent hover:underline"
              >
                <span className="font-mono text-xs text-fg-subtle">{r.code}</span> {f.l(r.name)}
              </Link>
            </dt>
            <dd className="tabular-nums">{aed(r.amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 bg-surface-2 px-5 py-2 font-semibold">
          <dt>{totalLabel ?? t('acct.total')}</dt>
          <dd className="tabular-nums">{aed(section.total)}</dd>
        </div>
      </dl>
    </Card>
  );
}

const sectionRows = (
  label: string,
  s: StatementSection,
  l: (x: { en: string; ar: string }) => string
): (string | number)[][] => [
  [label, '', ''],
  ...s.rows.map((r) => ['', `${r.code} ${l(r.name)}`, r.amount]),
  ['', '', s.total]
];

export function StatementsPage() {
  const { t } = useTranslation();
  // A link can open a tab directly, such as /finance/balance-sheet?tab=cashFlow from the finance reports.
  const [tab, setTab] = useState<
    'bs' | 'pnl' | 'budget' | 'cashFlow' | 'project' | 'compare' | 'costCentres' | 'customer'
  >(() => (new URLSearchParams(window.location.search).get('tab') === 'cashFlow' ? 'cashFlow' : 'bs'));
  return (
    <div className={page}>
      <PageHeader title={t('acct.fs.title')} description={t('acct.fs.subtitle')} />
      <Tabs
        tabs={[
          { id: 'bs', label: t('acct.fs.tabBs') },
          { id: 'pnl', label: t('acct.fs.tabPnl') },
          { id: 'budget', label: t('acct.budget.tab') },
          { id: 'cashFlow', label: t('acct.cf.tab') },
          { id: 'project', label: t('acct.fs.tabProject') },
          { id: 'compare', label: t('acct.mr.compare') },
          { id: 'costCentres', label: t('acct.mr.costCentres') },
          { id: 'customer', label: t('acct.mr.customer') }
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'bs' && <BalanceSheetView />}
      {tab === 'pnl' && <ProfitAndLossView />}
      {tab === 'budget' && <BudgetView />}
      {tab === 'cashFlow' && <CashFlowView />}
      {tab === 'project' && <ProfitabilityView />}
      {tab === 'compare' && <ComparisonView />}
      {tab === 'costCentres' && <CostCentreView />}
      {tab === 'customer' && <CustomerStatementView />}
      <p className="text-xs text-fg-subtle">{t('acct.currencyNote')}</p>
    </div>
  );
}

function BalanceSheetView() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const { data, isLoading, isError, refetch } = useBalanceSheet({ asOf: filter.to, projectId: filter.projectId });
  return (
    <>
      <BooksFilters value={filter} onChange={setFilter} asOf />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <BalanceCheck difference={data.difference} />
              <div className="flex gap-2">
                <ExportButtons
                  name={`balance-sheet-${data.asOf}`}
                  title={`${t('acct.fs.tabBs')} · ${f.date(data.asOf)}`}
                  headers={[t('acct.type'), t('acct.account'), t('acct.balance')]}
                  rows={[
                    ...sectionRows(t('acct.fs.assets'), data.assets, f.l),
                    ...sectionRows(t('acct.fs.liabilities'), data.liabilities, f.l),
                    ...sectionRows(t('acct.fs.equity'), data.equity, f.l),
                    [t('acct.fs.currentEarnings'), '', data.currentEarnings]
                  ]}
                />
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <SectionCard title={t('acct.fs.assets')} section={data.assets} />
              <div className="space-y-4">
                <SectionCard title={t('acct.fs.liabilities')} section={data.liabilities} />
                <SectionCard title={t('acct.fs.equity')} section={data.equity} />
                <Card className="space-y-1 px-5 py-3 text-[13px]">
                  <p className="flex justify-between gap-4">
                    <span>{t('acct.fs.currentEarnings')}</span>
                    <span className="tabular-nums">{aed(data.currentEarnings)}</span>
                  </p>
                  <p className="flex justify-between gap-4 font-semibold">
                    <span>{t('acct.fs.totalLiabEquity')}</span>
                    <span className="tabular-nums">
                      {aed(data.liabilities.total + data.equity.total + data.currentEarnings)}
                    </span>
                  </p>
                </Card>
              </div>
            </div>
          </>
        )}
      </BooksGuard>
    </>
  );
}

function ProfitAndLossView() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const { role } = usePermission();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const [costCentre, setCostCentre] = useState('');
  const centres = useFixedList('costCentres');
  const { data, isLoading, isError, refetch } = useProfitAndLoss({ ...filter, costCentre: costCentre || undefined });
  const settings = useAccountingSettings();
  const save = useCommand(accountingRepository.updateSettings);
  const canSetPolicy = role === 'accountant' || role === 'gm';
  return (
    <>
      <Card className="flex flex-wrap items-center gap-3 px-5 py-4">
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.fs.policy')}
          <Select
            value={settings.data?.revenuePolicy ?? 'progress'}
            disabled={!canSetPolicy || save.isPending}
            onChange={(e) =>
              save.mutate(
                { revenuePolicy: e.target.value as RevenuePolicy },
                {
                  onSuccess: () => toast.success(t('acct.fs.policySaved')),
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
            className="h-8 min-w-64 text-[13px]"
          >
            {revenuePolicies.map((p) => (
              <option key={p} value={p}>
                {t(`acct.fs.policies.${p}`)}
              </option>
            ))}
          </Select>
        </label>
        <p className="max-w-xl text-xs text-fg-muted">{t('acct.fs.policyNote')}</p>
      </Card>
      <BooksFilters value={filter} onChange={setFilter} />
      <Card className="flex flex-wrap items-center gap-3 px-5 py-3">
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.budget.costCentre')}
          <Select
            value={costCentre}
            onChange={(e) => setCostCentre(e.target.value)}
            className="h-8 min-w-48 text-[13px]"
          >
            <option value="">{t('acct.budget.allCentres')}</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>
                {f.l(c.label)}
              </option>
            ))}
          </Select>
        </label>
      </Card>
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatTiles
                tiles={[
                  { label: t('acct.fs.revenue'), value: aed(data.revenue.total) },
                  { label: t('acct.fs.grossProfit'), value: aed(data.grossProfit) },
                  { label: t('acct.fs.expenses'), value: aed(data.expenses.total) },
                  { label: t('acct.fs.netProfit'), value: aed(data.netProfit) }
                ]}
              />
              <div className="flex gap-2">
                <ExportButtons
                  name={`profit-and-loss-${data.from}-${data.to}`}
                  title={`${t('acct.fs.tabPnl')} · ${f.date(data.from)} – ${f.date(data.to)}`}
                  headers={
                    hasBudget(data)
                      ? [
                          t('acct.type'),
                          t('acct.account'),
                          t('acct.budget.actual'),
                          t('acct.budget.budget'),
                          t('acct.budget.variance'),
                          t('acct.budget.variancePct')
                        ]
                      : [t('acct.type'), t('acct.account'), t('acct.balance')]
                  }
                  rows={
                    hasBudget(data)
                      ? budgetExportRows(data, t, f.l)
                      : [
                          ...sectionRows(t('acct.fs.revenue'), data.revenue, f.l),
                          ...sectionRows(t('acct.fs.costOfSales'), data.costOfSales, f.l),
                          [t('acct.fs.grossProfit'), '', data.grossProfit],
                          ...sectionRows(t('acct.fs.expenses'), data.expenses, f.l),
                          [t('acct.fs.netProfit'), '', data.netProfit]
                        ]
                  }
                />
              </div>
            </div>
            {hasBudget(data) ? (
              <BudgetVsActual data={data} />
            ) : (
              <div className="grid gap-4 lg:grid-cols-3">
                <SectionCard title={t('acct.fs.revenue')} section={data.revenue} />
                <SectionCard title={t('acct.fs.costOfSales')} section={data.costOfSales} />
                <SectionCard title={t('acct.fs.expenses')} section={data.expenses} />
              </div>
            )}
          </>
        )}
      </BooksGuard>
    </>
  );
}

/** ACC-01: whether the period has an approved budget to compare with. */
const hasBudget = (p: ProfitAndLoss) =>
  Boolean(p.budget) && [p.revenue, p.costOfSales, p.expenses].some((s) => (s.budget ?? 0) !== 0);

const PNL_SECTIONS = ['revenue', 'costOfSales', 'expenses'] as const;

function budgetExportRows(
  p: ProfitAndLoss,
  t: (key: string) => string,
  l: (x: { en: string; ar: string }) => string
): (string | number)[][] {
  const pct = (v?: number | null) => (v === null || v === undefined ? '' : v);
  return [
    ...PNL_SECTIONS.flatMap((key) => [
      [t(`acct.fs.${key}`), '', '', '', '', ''],
      ...p[key].rows.map((r) => [
        '',
        `${r.code} ${l(r.name)}`,
        r.amount,
        r.budget ?? 0,
        r.variance ?? 0,
        pct(r.variancePercent)
      ]),
      ['', '', p[key].total, p[key].budget ?? 0, p[key].variance ?? 0, pct(p[key].variancePercent)]
    ]),
    [
      t('acct.fs.netProfit'),
      '',
      p.netProfit,
      p.budget?.netProfit.budget ?? 0,
      p.budget?.netProfit.variance ?? 0,
      pct(p.budget?.netProfit.variancePercent)
    ]
  ];
}

/** ACC-01: each P&L line against the approved budget of the period: budget, variance and variance %. */
function BudgetVsActual({ data }: { data: ProfitAndLoss }) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const cell = 'px-3 py-2 text-end tabular-nums';
  const pct = (v?: number | null) => (v === null || v === undefined ? '—' : `${f.number(v)}%`);
  // Over budget on income is good; over budget on costs is not.
  const tone = (key: string, v?: number) =>
    !v ? '' : (key === 'revenue' || key === 'profit') === v > 0 ? 'text-success' : 'text-danger';
  const figures = (
    key: string,
    actual: number,
    b?: { budget?: number; variance?: number; variancePercent?: number | null }
  ) => (
    <>
      <td className={cell}>{aed(actual)}</td>
      <td className={cell}>{aed(b?.budget ?? 0)}</td>
      <td className={cn(cell, tone(key, b?.variance))}>{aed(b?.variance ?? actual)}</td>
      <td className={cn(cell, tone(key, b?.variance))}>{pct(b?.variancePercent)}</td>
    </>
  );
  return (
    <div className="space-y-2">
      {data.budgetBasis === 'project' && <p className="text-xs text-fg-muted">{t('acct.budget.projectBasis')}</p>}
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2 text-xs text-fg-subtle">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t('acct.account')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('acct.budget.actual')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('acct.budget.budget')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('acct.budget.variance')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('acct.budget.variancePct')}</th>
            </tr>
          </thead>
          <tbody>
            {PNL_SECTIONS.map((key) => (
              <SectionRows key={key} sectionKey={key} section={data[key]} figures={figures} />
            ))}
            <tr className="border-t border-line bg-surface-2 font-semibold">
              <td className="px-3 py-2">{t('acct.fs.netProfit')}</td>
              {figures('profit', data.netProfit, data.budget?.netProfit)}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SectionRows({
  sectionKey,
  section,
  figures
}: {
  sectionKey: string;
  section: StatementSection;
  figures: (
    key: string,
    actual: number,
    b?: { budget?: number; variance?: number; variancePercent?: number | null }
  ) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <>
      <tr className="bg-surface-2 text-xs font-medium text-fg-subtle">
        <td className="px-3 py-1.5" colSpan={5}>
          {t(`acct.fs.${sectionKey}`)}
        </td>
      </tr>
      {section.rows.map((r) => (
        <tr key={r.accountId} className="border-t border-line">
          <td className="px-3 py-2">
            <Link to="/finance/ledger" search={{ account: r.accountId }} className="hover:text-accent hover:underline">
              <span className="me-2 font-mono text-xs text-fg-subtle">{r.code}</span>
              {f.l(r.name)}
            </Link>
          </td>
          {figures(sectionKey, r.amount, r)}
        </tr>
      ))}
      <tr className="border-t border-line font-medium">
        <td className="px-3 py-2">{t('acct.total')}</td>
        {figures(sectionKey, section.total, section)}
      </tr>
    </>
  );
}

/** Cash flow statement (indirect method) for the chosen period; closing cash ties to the balance sheet. */
function CashFlowView() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const { data, isLoading, isError, refetch } = useCashFlow({ from: filter.from, to: filter.to });
  const block = (title: string, rows: CashFlowRow[], total: number, totalLabel: string) => (
    <>
      <tr className="bg-surface-2 text-xs font-semibold text-fg-subtle">
        <th scope="rowgroup" colSpan={2} className="px-5 py-2 text-start">
          {title}
        </th>
      </tr>
      {rows.length === 0 && (
        <tr>
          <td colSpan={2} className="px-5 py-2 text-fg-subtle">
            {t('acct.fs.noLines')}
          </td>
        </tr>
      )}
      {rows.map((r) => (
        <tr key={r.key}>
          <td className="px-5 py-2 ps-8">{f.l(r.label)}</td>
          <td className="px-5 py-2 text-end tabular-nums">{aed(r.amount)}</td>
        </tr>
      ))}
      <tr className="font-semibold">
        <td className="px-5 py-2">{totalLabel}</td>
        <td className="px-5 py-2 text-end tabular-nums">{aed(total)}</td>
      </tr>
    </>
  );
  const sum = (rows: CashFlowRow[]) => rows.reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <BooksFilters value={filter} onChange={setFilter} />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatTiles
                tiles={[
                  { label: t('acct.cf.opening'), value: aed(data.openingCash), sub: f.date(data.from) },
                  { label: t('acct.cf.operating'), value: aed(data.operating) },
                  { label: t('acct.cf.netChange'), value: aed(data.netChange) },
                  { label: t('acct.cf.closing'), value: aed(data.closingCash), sub: f.date(data.to) }
                ]}
              />
              <ExportButtons
                name={`cash-flow-${data.from}-${data.to}`}
                title={`${t('acct.cf.title')} · ${f.date(data.from)} – ${f.date(data.to)}`}
                headers={[t('acct.name'), t('acct.balance')]}
                rows={[
                  [t('acct.cf.netProfit'), data.netProfit],
                  ...data.adjustments.map((r) => [f.l(r.label), r.amount]),
                  ...data.workingCapital.map((r) => [f.l(r.label), r.amount]),
                  [t('acct.cf.operating'), data.operating],
                  ...data.investing.map((r) => [f.l(r.label), r.amount]),
                  [t('acct.cf.investing'), data.investingTotal],
                  ...data.financing.map((r) => [f.l(r.label), r.amount]),
                  [t('acct.cf.financing'), data.financingTotal],
                  [t('acct.cf.netChange'), data.netChange],
                  [t('acct.cf.opening'), data.openingCash],
                  [t('acct.cf.closing'), data.closingCash]
                ]}
              />
            </div>
            <BalanceCheck difference={data.difference} />
            <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
              <Card className="overflow-hidden">
                <CardHeader title={t('acct.cf.title')} subtitle={t('acct.cf.subtitle')} />
                <table className="w-full text-[13px]">
                  <tbody className="divide-y divide-line">
                    <tr className="font-semibold">
                      <td className="px-5 py-2">{t('acct.cf.netProfit')}</td>
                      <td className="px-5 py-2 text-end tabular-nums">{aed(data.netProfit)}</td>
                    </tr>
                    {block(
                      t('acct.cf.adjustments'),
                      data.adjustments,
                      sum(data.adjustments),
                      t('acct.cf.adjustmentsTotal')
                    )}
                    {block(
                      t('acct.cf.workingCapital'),
                      data.workingCapital,
                      sum(data.workingCapital),
                      t('acct.cf.workingCapitalTotal')
                    )}
                    <tr className="bg-surface-2 font-semibold">
                      <td className="px-5 py-2">{t('acct.cf.operating')}</td>
                      <td className="px-5 py-2 text-end tabular-nums">{aed(data.operating)}</td>
                    </tr>
                    {block(t('acct.cf.investingTitle'), data.investing, data.investingTotal, t('acct.cf.investing'))}
                    {block(t('acct.cf.financingTitle'), data.financing, data.financingTotal, t('acct.cf.financing'))}
                    <tr className="bg-surface-2 font-semibold">
                      <td className="px-5 py-2">{t('acct.cf.netChange')}</td>
                      <td className="px-5 py-2 text-end tabular-nums">{aed(data.netChange)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-2">{t('acct.cf.opening')}</td>
                      <td className="px-5 py-2 text-end tabular-nums">{aed(data.openingCash)}</td>
                    </tr>
                    <tr className="font-semibold">
                      <td className="px-5 py-2">{t('acct.cf.closing')}</td>
                      <td className="px-5 py-2 text-end tabular-nums">{aed(data.closingCash)}</td>
                    </tr>
                  </tbody>
                </table>
              </Card>
              <Card className="overflow-hidden">
                <CardHeader title={t('acct.cf.cashAccounts')} subtitle={t('acct.cf.cashAccountsSub')} />
                <dl className="divide-y divide-line text-[13px]">
                  {data.cashAccounts.map((a) => (
                    <div key={a.accountId} className="flex justify-between gap-4 px-5 py-2">
                      <dt>
                        <span className="font-mono text-xs text-fg-subtle">{a.code}</span> {f.l(a.name)}
                      </dt>
                      <dd className="tabular-nums">{aed(a.closing)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 bg-surface-2 px-5 py-2 font-semibold">
                    <dt>{t('acct.cf.closing')}</dt>
                    <dd className="tabular-nums">{aed(data.closingCash)}</dd>
                  </div>
                </dl>
              </Card>
            </div>
          </>
        )}
      </BooksGuard>
    </>
  );
}

function ProfitabilityView() {
  const { t } = useTranslation();
  const f = useFormat();
  const projects = useProjectList();
  const [projectId, setProjectId] = useState('');
  const chosen = projectId || projects.find((p) => p.code === 'PRJ-2026-001')?.id || projects[0]?.id || '';
  const { data, isLoading, isError, refetch } = useProfitability(chosen);
  const money = (v: number) => f.money(v);
  const pct = (v: number) => f.percent(v);
  return (
    <>
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.fs.pickProject')}
          <Select value={chosen} onChange={(e) => setProjectId(e.target.value)} className="h-8 min-w-72 text-[13px]">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {f.l(p.title)}
              </option>
            ))}
          </Select>
        </label>
      </Card>
      <BooksGuard isLoading={isLoading && Boolean(chosen)} isError={isError} retry={() => void refetch()}>
        {data && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="px-5 py-4 text-[13px]">
              <dl className="space-y-2">
                <Line label={t('acct.fs.contractValue')} value={money(data.contractValue)} />
                <Line label={t('acct.fs.estimatedCost')} value={money(data.estimatedCost)} />
                <Line
                  strong
                  label={t('acct.fs.estimatedProfit')}
                  value={`${money(data.estimatedProfit)} · ${t('acct.fs.margin', { pct: pct(data.estimatedMargin) })}`}
                />
              </dl>
            </Card>
            <Card className="px-5 py-4 text-[13px]">
              <dl className="space-y-2">
                <Line label={t('acct.fs.recognized')} value={money(data.recognizedRevenue)} />
                <Line
                  label={t('acct.fs.actualCost')}
                  value={data.actualCost ? money(data.actualCost) : t('acct.fs.noCostYet')}
                />
                <Line
                  strong
                  label={t('acct.fs.actualProfit')}
                  value={
                    data.actualCost
                      ? `${money(data.actualProfit)} · ${t('acct.fs.margin', { pct: pct(data.actualMargin) })}`
                      : '—'
                  }
                />
              </dl>
              <p className="mt-3 text-xs text-fg-subtle">{t('acct.fs.laborNote')}</p>
            </Card>
          </div>
        )}
      </BooksGuard>
    </>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'border-t border-line pt-2 font-semibold')}>
      <dt className={strong ? '' : 'text-fg-muted'}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/* ---------- VAT ---------- */

const quarterRange = (year: number, q: number) => {
  const start = new Date(Date.UTC(year, (q - 1) * 3, 1));
  const end = new Date(Date.UTC(year, q * 3, 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
};

export function VatPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const canPost = useCanPost();
  const settings = useAccountingSettings();
  const save = useCommand(accountingRepository.updateSettings);
  const [editing, setEditing] = useState(false);
  const now = new Date();
  const current = { year: now.getUTCFullYear(), q: Math.floor(now.getUTCMonth() / 3) + 1 };
  const quarters = Array.from({ length: 6 }, (_, i) => {
    const n = current.q - 1 - i;
    const year = current.year + Math.floor(n / 4);
    const q = (((n % 4) + 4) % 4) + 1;
    return { id: `${year}-Q${q}`, year, q, ...quarterRange(year, q) };
  });
  const [period, setPeriod] = useState(quarters[0].id);
  const chosen = quarters.find((q) => q.id === period) ?? quarters[0];
  const { data, isLoading, isError, refetch } = useVatReturn({ from: chosen.from, to: chosen.to });
  /** VAT 201 boxes: box number, description, amount (net) and VAT. A memo line has no box and is not totalled. */
  const rows: { box: string; label: string; amount?: number; vat?: number; memo?: boolean; total?: boolean }[] = data
    ? [
        { box: '1', label: t('acct.vat.box.standardSales'), amount: data.taxableSales, vat: data.outputVat },
        // PRC-05: imports under the reverse charge, with the VAT we self-assess on them (recovered in box 9/10).
        ...(data.reverseChargeSupplies
          ? [
              {
                box: '3',
                label: t('acct.vat.box.reverseCharge'),
                amount: data.reverseChargeSupplies,
                vat: data.reverseChargeVat
              }
            ]
          : []),
        { box: '4', label: t('acct.vat.box.zeroRated'), amount: data.zeroRatedSales, vat: 0 },
        { box: '5', label: t('acct.vat.box.exempt'), amount: data.exemptSales },
        { box: '8', label: t('acct.vat.box.totalSales'), amount: data.totalSales, vat: data.outputVat, total: true },
        { box: '', label: t('acct.vat.box.outOfScope'), amount: data.outOfScopeSales, memo: true },
        { box: '9', label: t('acct.vat.box.standardExpenses'), amount: data.taxablePurchases, vat: data.inputVat },
        { box: '', label: t('acct.vat.box.nonVatPurchases'), amount: data.nonVatPurchases, memo: true },
        {
          box: '14',
          label: data.netPayable >= 0 ? t('acct.vat.netPayable') : t('acct.vat.refundable'),
          vat: Math.abs(data.netPayable),
          total: true
        }
      ]
    : [];
  const cell = (v?: number) => (v === undefined ? '—' : aed(v));

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.vat.title')}
        description={t('acct.vat.subtitle')}
        actions={
          <Select
            aria-label={t('acct.vat.period')}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-8 text-[13px]"
          >
            {quarters.map((q) => (
              <option key={q.id} value={q.id}>
                {t('acct.vat.quarter', { q: q.q, year: q.year })}
              </option>
            ))}
          </Select>
        }
      />
      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="text-xs text-fg-subtle">{t('acct.vat.trn')}</p>
          <p className="font-mono text-lg">{settings.data?.trn ?? '—'}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabledReason={canPost ? undefined : t('acct.readOnly')}
          onClick={() => setEditing(true)}
        >
          {t('acct.vat.editTrn')}
        </Button>
      </Card>
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <Card className="overflow-hidden">
              <CardHeader
                title={`${t('acct.vat.period')}: ${f.date(data.from)} – ${f.date(data.to)}`}
                action={
                  <div className="flex gap-2">
                    <ExportButtons
                      name={`vat-return-${chosen.id}`}
                      title={`${t('acct.vat.title')} ${chosen.id} · TRN ${data.trn}`}
                      headers={[t('acct.vat.boxNo'), t('acct.name'), t('acct.vat.amount'), t('acct.vat.vatAmount')]}
                      rows={rows.map((r) => [r.box, r.label, r.amount ?? '', r.vat ?? ''])}
                    />
                  </div>
                }
              />
              <table className="w-full text-[13px]">
                <thead className="bg-surface-2 text-xs text-fg-subtle">
                  <tr>
                    <th scope="col" className="w-14 px-5 py-2 text-start font-medium">
                      {t('acct.vat.boxNo')}
                    </th>
                    <th scope="col" className="py-2 text-start font-medium">
                      {t('acct.name')}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t('acct.vat.amount')}
                    </th>
                    <th scope="col" className="px-5 py-2 text-end font-medium">
                      {t('acct.vat.vatAmount')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr
                      key={r.label}
                      className={cn(r.total && 'bg-surface-2 font-semibold', r.memo && 'text-fg-muted italic')}
                    >
                      <td className="px-5 py-2.5 font-mono text-xs">{r.box || t('acct.vat.memo')}</td>
                      <td className="py-2.5">{r.label}</td>
                      <td className="px-3 py-2.5 text-end tabular-nums">{cell(r.amount)}</td>
                      <td className="px-5 py-2.5 text-end tabular-nums">{cell(r.vat)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card className="space-y-2 px-5 py-4 text-xs text-fg-muted">
              <p>{t('acct.vat.treatments')}</p>
              <p>{t('acct.vat.billAssumption')}</p>
            </Card>
          </>
        )}
      </BooksGuard>
      <FormDialog
        key={settings.data?.trn ?? 'trn'}
        schema={trnFormSchema}
        serverError={save.error}
        open={editing}
        onClose={() => setEditing(false)}
        title={t('acct.vat.editTrn')}
        submitLabel={t('common.save')}
        busy={save.isPending}
        initial={{ trn: settings.data?.trn ?? '' }}
        fields={[{ name: 'trn', label: t('acct.vat.trn'), required: true, full: true }]}
        onSubmit={(v) =>
          save.mutate(v, {
            onSuccess: () => {
              setEditing(false);
              toast.success(t('acct.vat.trnSaved'));
            },
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      />
    </div>
  );
}

/* ---------- Corporate tax (UAE-02) ---------- */

/**
 * The Corporate Tax computation of a tax period: accounting profit, plus the non-deductible share of each expense
 * account (set in the chart of accounts), gives taxable income; 0% up to the threshold and 9% above it.
 */
export function CorporateTaxPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const { fiscalYearStartMonth } = useCompanyProfile();
  const [today] = useState(() => businessDay(currentTime()));
  const periods = taxPeriods(fiscalYearStartMonth, today);
  const [period, setPeriod] = useState(periods[0].id);
  const chosen = periods.find((p) => p.id === period) ?? periods[0];
  const { data, isLoading, isError, refetch } = useCorporateTax({ from: chosen.from, to: chosen.to });
  const rows: { label: string; amount: number; total?: boolean; indent?: boolean }[] = data
    ? [
        { label: t('acct.ct.accountingProfit'), amount: data.accountingProfit },
        ...data.adjustments.map((a) => ({
          label: t('acct.ct.addBack', {
            account: `${a.code} · ${f.l(a.name)}`,
            pct: f.percent(a.disallowedPercent),
            expense: aed(a.expense)
          }),
          amount: a.disallowed,
          indent: true
        })),
        { label: t('acct.ct.totalDisallowed'), amount: data.totalDisallowed },
        { label: t('acct.ct.taxableIncome'), amount: data.taxableIncome, total: true },
        { label: t('acct.ct.zeroBand', { threshold: aed(data.threshold) }), amount: data.zeroRateBand },
        { label: t('acct.ct.atRate', { rate: f.percent(data.rate) }), amount: data.taxableAtRate },
        { label: t('acct.ct.tax', { rate: f.percent(data.rate) }), amount: data.corporateTax, total: true }
      ]
    : [];

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.ct.title')}
        description={t('acct.ct.subtitle')}
        actions={
          <Select
            aria-label={t('acct.ct.period')}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-8 text-[13px]"
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {t('acct.ct.year', { year: p.id })}
              </option>
            ))}
          </Select>
        }
      />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <StatTiles
              tiles={[
                { label: t('acct.fs.revenue'), value: aed(data.revenue) },
                { label: t('acct.ct.accountingProfit'), value: aed(data.accountingProfit) },
                { label: t('acct.ct.taxableIncome'), value: aed(data.taxableIncome) },
                { label: t('acct.ct.tax', { rate: f.percent(data.rate) }), value: aed(data.corporateTax) }
              ]}
            />
            <Card className="overflow-hidden">
              <CardHeader
                title={`${t('acct.ct.period')}: ${f.date(data.from)} – ${f.date(data.to)}`}
                action={
                  <ExportButtons
                    name={`corporate-tax-${chosen.id.replace('/', '-')}`}
                    title={`${t('acct.ct.title')} ${chosen.id}`}
                    headers={[t('acct.name'), t('acct.vat.amount')]}
                    rows={rows.map((r) => [r.label, r.amount])}
                  />
                }
              />
              <table className="w-full text-[13px]">
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.label} className={cn(r.total && 'bg-surface-2 font-semibold')}>
                      <td className={cn('py-2.5', r.indent ? 'ps-10 text-fg-muted' : 'ps-5')}>{r.label}</td>
                      <td className="px-5 py-2.5 text-end tabular-nums">{aed(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card className="space-y-2 px-5 py-4 text-xs text-fg-muted">
              {data.adjustments.length === 0 && <p>{t('acct.ct.noAdjustments')}</p>}
              {data.to >= today && <p>{t('acct.ct.openPeriod')}</p>}
              {data.reliefPossible && (
                <p className="text-fg">
                  {t('acct.ct.relief', {
                    limit: aed(CORPORATE_TAX.reliefRevenue),
                    until: f.date(CORPORATE_TAX.reliefUntil)
                  })}
                </p>
              )}
              <p>{t('acct.ct.howTo')}</p>
              <p>{t('acct.ct.advisor')}</p>
            </Card>
          </>
        )}
      </BooksGuard>
    </div>
  );
}
