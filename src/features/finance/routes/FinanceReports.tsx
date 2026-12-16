import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SimpleBarChart, TargetChart } from '../../../components/ui/SimpleBarChart';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useCompanyFigures } from '../../backoffice/api';
import { FinanceGuard } from './FinancePages';
import { page } from '../../../lib/layout';
import { useClientById } from '../../../hooks/useLookups';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';
import { PredictiveAlerts } from '../../ai/components/PredictiveAlerts';
import { agingBucketText, agingColors } from '../aging';

type Report = 'pnl' | 'cash' | 'aging' | 'system' | 'client';

const noFigures: NonNullable<ReturnType<typeof useCompanyFigures>['data']> = {
  months: [],
  receivables: [],
  payables: [],
  overdueCount: 0,
  overdueAmount: 0,
  bySystem: [],
  byCity: [],
  topClients: [],
  marginByProject: [],
  portfolio: { projects: 0, contractValue: 0, cashCollected: 0, invoiced: 0, recognizedRevenue: 0 },
  collectionRate: 0
};

function useFigures() {
  const { data, isLoading, isError, refetch } = useCompanyFigures();
  return {
    figures: data ?? noFigures,
    isLoading,
    isError,
    retry: () => void refetch()
  };
}

/** One link per charted client to that client's invoices, so each bar opens its records. */
function ClientInvoiceLinks({ ids }: { ids: string[] }) {
  const clientById = useClientById();
  const f = useFormat();
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-4">
      {ids.map((id) => (
        <DrilldownLink key={id} route="/finance/invoices" filters={{ client: id }} label={f.l(clientById(id)?.name)} />
      ))}
    </div>
  );
}

export function FinancialDashboard() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { figures, isLoading, isError, retry } = useFigures();
  const money = (v: number) => f.money(v, { compact: true });
  const sum = (key: 'revenue' | 'expenses' | 'profit' | 'cashIn' | 'cashOut') =>
    figures.months.reduce((s, m) => s + m[key], 0);
  const margins = [...figures.marginByProject].sort((a, b) => a.margin - b.margin).slice(0, 8);

  return (
    <div className={page}>
      <PageHeader title={t('finance.dash.title')} description={t('finance.dash.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('dashboard.series.revenue'),
            value: money(sum('revenue')),
            sub: t('dashboard.last12'),
            to: '/finance/invoices'
          },
          {
            label: t('dashboard.series.expenses'),
            value: money(sum('expenses')),
            sub: t('dashboard.last12'),
            to: '/finance/payables'
          },
          {
            label: t('dashboard.series.profit'),
            value: money(sum('profit')),
            sub: t('dashboard.last12'),
            to: '/finance/reports'
          },
          {
            label: t('finance.dash.cash'),
            value: money(sum('cashIn') - sum('cashOut')),
            sub: t('finance.dash.cashSub'),
            to: '/finance/payments'
          }
        ]}
      />

      <PredictiveAlerts kinds={['cashFlowPressure']} />

      <FinanceGuard isLoading={isLoading} isError={isError} retry={retry}>
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={t('finance.dash.portfolio')}
              subtitle={t('finance.dash.portfolioSub', { n: f.number(figures.portfolio.projects) })}
            />
            <dl className="mx-5 mb-5 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: t('fin.contract'), value: figures.portfolio.contractValue, note: t('fin.contractNote') },
                { label: t('fin.invoiced'), value: figures.portfolio.invoiced, note: t('fin.invoicedNote') },
                { label: t('fin.cashCollected'), value: figures.portfolio.cashCollected, note: t('fin.cashNote') },
                {
                  label: t('fin.recognized'),
                  value: figures.portfolio.recognizedRevenue,
                  note: t('fin.recognizedPolicy')
                }
              ].map((x) => (
                <div key={x.label} className="bg-surface px-4 py-3">
                  <dt className="text-xs text-fg-subtle">{x.label}</dt>
                  <dd className="mt-0.5 text-lg font-semibold tabular-nums">{money(x.value)}</dd>
                  <dd className="mt-0.5 text-[11px] leading-snug text-fg-subtle">{x.note}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title={t('finance.dash.revenueExpenses')}
                subtitle={t('dashboard.last12')}
                action={<DrilldownLink route="/finance/invoices" />}
              />
              <TargetChart
                data={figures.months.map((m) => ({ month: m.month, sales: m.revenue, target: m.expenses }))}
                format={money}
                names={{ sales: t('dashboard.series.revenue'), target: t('dashboard.series.expenses') }}
              />
            </Card>
            <Card>
              <CardHeader
                title={t('finance.dash.cashFlow')}
                subtitle={t('dashboard.last12')}
                action={<DrilldownLink route="/finance/payments" />}
              />
              <TargetChart
                data={figures.months.map((m) => ({ month: m.month, sales: m.cashIn, target: m.cashOut }))}
                format={money}
                names={{ sales: t('dashboard.series.cashIn'), target: t('dashboard.series.cashOut') }}
              />
            </Card>
            <Card>
              <CardHeader
                title={t('finance.dash.aging')}
                action={<DrilldownLink route="/finance/receivables" filters={{ status: 'overdue' }} />}
              />
              <SimpleBarChart
                data={figures.receivables.map((r, i) => ({
                  name: agingBucketText(t, r.bucket),
                  value: r.amount,
                  color: agingColors[i]
                }))}
                format={money}
                label={t('finance.ar.total')}
              />
            </Card>
            <Card>
              <CardHeader title={t('dashboard.topClientsTitle')} subtitle={t('dashboard.last12')} />
              <SimpleBarChart
                data={figures.topClients.map((c) => ({
                  name: f.l(clientById(c.clientId)?.name).slice(0, 18),
                  value: c.revenue
                }))}
                format={money}
                label={t('dashboard.series.revenue')}
              />
              <ClientInvoiceLinks ids={figures.topClients.map((c) => c.clientId)} />
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader
                title={t('finance.dash.margin')}
                subtitle={t('finance.dash.marginSub')}
                action={<DrilldownLink route="/finance/costing" />}
              />
              <SimpleBarChart
                data={margins.map((m) => ({
                  name: m.project.code,
                  value: Math.round(m.margin * 10) / 10,
                  color: m.margin < 25 ? 'var(--color-chart-amber)' : 'var(--color-chart-green)'
                }))}
                format={(v) => f.percent(v, 1)}
                label={t('fin.margin')}
              />
            </Card>
          </div>
        </div>
      </FinanceGuard>
    </div>
  );
}

export function FinancialReportsPage() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { figures, isLoading, isError, retry } = useFigures();
  const [tab, setTab] = useState<Report>('pnl');
  const money = (v: number) => f.money(v, { compact: true });

  return (
    <div className={page}>
      <PageHeader title={t('finance.rep.title')} description={t('finance.rep.subtitle')} />
      <Tabs<Report>
        value={tab}
        onChange={setTab}
        tabs={(['pnl', 'cash', 'aging', 'system', 'client'] as const).map((id) => ({
          id,
          label: t(`finance.rep.${id}`)
        }))}
      />

      <FinanceGuard isLoading={isLoading} isError={isError} retry={retry}>
        <Card>
          <CardHeader
            title={t(`finance.rep.${tab}`)}
            subtitle={t('dashboard.last12')}
            action={
              <DrilldownLink
                route={
                  tab === 'aging' ? '/finance/receivables' : tab === 'cash' ? '/finance/payments' : '/finance/invoices'
                }
                filters={tab === 'aging' ? { status: 'overdue' } : undefined}
              />
            }
          />
          {tab === 'pnl' && (
            <TargetChart
              data={figures.months.map((m) => ({ month: m.month, sales: m.revenue, target: m.profit }))}
              format={money}
              names={{ sales: t('dashboard.series.revenue'), target: t('dashboard.series.profit') }}
            />
          )}
          {tab === 'cash' && (
            <>
              <TargetChart
                data={figures.months.map((m) => ({ month: m.month, sales: m.cashIn, target: m.cashOut }))}
                format={money}
                names={{ sales: t('dashboard.series.cashIn'), target: t('dashboard.series.cashOut') }}
              />
              <p className="flex flex-wrap items-center gap-2 px-5 pb-4 text-xs text-fg-subtle">
                {t('finance.rep.cashFlowNote')}
                <DrilldownLink
                  route="/finance/balance-sheet"
                  filters={{ tab: 'cashFlow' }}
                  label={t('finance.rep.cashFlowLink')}
                />
              </p>
            </>
          )}
          {tab === 'aging' && (
            <div className="grid gap-2 lg:grid-cols-2">
              <div>
                <p className="px-5 text-xs text-fg-subtle">{t('finance.ar.title')}</p>
                <SimpleBarChart
                  data={figures.receivables.map((r) => ({
                    name: agingBucketText(t, r.bucket),
                    value: r.amount
                  }))}
                  format={money}
                  label={t('finance.ar.total')}
                />
              </div>
              <div>
                <p className="px-5 text-xs text-fg-subtle">{t('finance.ap.title')}</p>
                <SimpleBarChart
                  data={figures.payables.map((r) => ({
                    name: agingBucketText(t, r.bucket),
                    value: r.amount,
                    color: 'var(--color-chart-orange)'
                  }))}
                  format={money}
                  label={t('finance.ap.open')}
                />
              </div>
            </div>
          )}
          {tab === 'system' && (
            <SimpleBarChart
              data={figures.bySystem.map((s) => ({
                name: f.l(systemById[s.system].label),
                value: s.value,
                color: systemById[s.system].color
              }))}
              format={money}
              label={t('dashboard.series.revenue')}
            />
          )}
          {tab === 'client' && (
            <>
              <SimpleBarChart
                data={figures.topClients.map((c) => ({
                  name: f.l(clientById(c.clientId)?.name).slice(0, 18),
                  value: c.revenue
                }))}
                format={money}
                label={t('dashboard.series.revenue')}
              />
              <ClientInvoiceLinks ids={figures.topClients.map((c) => c.clientId)} />
            </>
          )}
        </Card>
      </FinanceGuard>
    </div>
  );
}
