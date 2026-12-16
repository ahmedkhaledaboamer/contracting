import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { ActivityIcon, BanknoteIcon, HandCoinsIcon, InfoIcon, LandmarkIcon, TargetIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';
import { buildDrilldownHref } from '../../../components/ui/drilldown';
import { Tooltip } from '../../../components/ui/Tooltip';
import { useFormat } from '../../../lib/format';
import { useEmployeeName } from '../../../hooks/useLookups';
import type { DashboardData } from '../api';
import { scopeSearch } from '../../../lib/dashboardScope';

/** A figure's label with its definition from the metric dictionary (FIN-01) on hover. */
function MetricLabel({ id, label }: { id: string; label: string }) {
  const { t } = useTranslation();
  return (
    <dt className="flex items-center gap-1 text-xs text-fg-subtle">
      {label}
      <Tooltip content={t(`metrics.${id}`)}>
        <InfoIcon className="size-3 cursor-help text-fg-subtle" aria-label={t(`metrics.${id}`)} tabIndex={0} />
      </Tooltip>
    </dt>
  );
}

interface Figure {
  id: string;
  label: string;
  value: string;
  sub?: string;
  tone?: 'danger' | 'success';
  /** FIN-02: the records behind the figure (invoices, receipts, journal entries…). */
  href?: string;
}

const dayBefore = (iso: string) => new Date(Date.parse(iso) - 86_400_000).toISOString().slice(0, 10);

/** The journal entries of the dashboard's books period, on accounts at or under `account` (FIN-02). */
const journalHref = (data: DashboardData, account: string, source?: string) =>
  buildDrilldownHref('/finance/journal', { from: data.cash.from, to: data.cash.to, account, source });

function Figures({ items, cols = 4 }: { items: Figure[]; cols?: 2 | 3 | 4 }) {
  const grid = cols === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2';
  return (
    <dl className={`mx-5 mb-5 grid gap-px overflow-hidden rounded-lg border border-line bg-line ${grid}`}>
      {items.map((x, i) => (
        <div
          key={x.id + x.label}
          // An odd last figure in two columns takes the whole row rather than leaving a gap.
          className={`bg-surface px-4 py-3 ${cols === 2 && items.length % 2 === 1 && i === items.length - 1 ? 'sm:col-span-2' : ''}`}
        >
          <MetricLabel id={x.id} label={x.label} />
          <dd
            className={`mt-0.5 text-lg font-semibold tabular-nums ${x.tone === 'danger' ? 'text-danger' : x.tone === 'success' ? 'text-success' : ''}`}
          >
            {x.href ? (
              <a href={x.href} className="hover:text-accent hover:underline">
                {x.value}
              </a>
            ) : (
              x.value
            )}
          </dd>
          {x.sub && <dd className="mt-0.5 text-[11px] leading-snug text-fg-subtle">{x.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** DASH-02 and DASH-03: signed sales, invoiced, recognized and cash kept apart; profit and margins. */
export function FinancialOverview({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const m = data.finance;
  const money = (v: number) => f.money(v, { compact: true });
  const pct = (v: number) => f.percent(v);
  return (
    <Card>
      <CardHeader
        title={t('dashboard.money.revenueTitle')}
        subtitle={t('dashboard.money.revenueSub')}
        icon={<LandmarkIcon className="size-4 text-accent" />}
        action={<DrilldownLink route="/finance/invoices" filters={scopeSearch(data.scope)} />}
      />
      <Figures
        items={[
          {
            id: 'signedSales',
            label: t('dashboard.money.signedSales'),
            value: money(m.signedSales),
            href: '/sales/contracts'
          },
          {
            id: 'invoicedRevenue',
            label: t('dashboard.money.invoiced'),
            value: money(m.invoicedRevenue),
            href: buildDrilldownHref('/finance/invoices', scopeSearch(data.scope))
          },
          {
            id: 'recognizedRevenue',
            label: t('dashboard.money.recognized'),
            value: money(m.recognizedRevenue),
            sub: t('dashboard.money.recognizedSub'),
            href: journalHref(data, '4000')
          },
          {
            id: 'cashReceived',
            label: t('dashboard.money.cashReceived'),
            value: money(m.cashReceived),
            href: journalHref(data, '1100', 'payment')
          }
        ]}
      />
      <Figures
        items={[
          {
            id: 'grossProfit',
            label: t('dashboard.money.grossProfit'),
            value: money(m.grossProfit),
            sub: t('dashboard.money.directCost', { v: money(m.directCost) }),
            tone: m.grossProfit < 0 ? 'danger' : undefined,
            href: journalHref(data, '5000')
          },
          { id: 'grossMargin', label: t('dashboard.money.grossMargin'), value: pct(m.grossMargin) },
          {
            id: 'netProfit',
            label: t('dashboard.money.netProfit'),
            value: money(m.netProfit),
            sub: t('dashboard.money.expenses', { v: money(m.expenses) }),
            tone: m.netProfit < 0 ? 'danger' : undefined,
            href: journalHref(data, '6000')
          },
          { id: 'netMargin', label: t('dashboard.money.netMargin'), value: pct(m.netMargin) }
        ]}
      />
    </Card>
  );
}

/** DASH-04 cash position, from the books, and the 30-day forecast. */
export function CashPositionCard({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const c = data.cash;
  const money = (v: number) => f.money(v, { compact: true });
  return (
    <Card>
      <CardHeader
        title={t('dashboard.money.cashTitle')}
        subtitle={t('dashboard.money.cashSub')}
        icon={<BanknoteIcon className="size-4 text-accent" />}
        action={<DrilldownLink route="/finance/payments" />}
      />
      <Figures
        cols={2}
        items={[
          {
            id: 'openingCash',
            label: t('dashboard.money.opening'),
            value: money(c.opening),
            href: buildDrilldownHref('/finance/journal', { to: dayBefore(c.from), account: '1100' })
          },
          {
            id: 'closingCash',
            label: t('dashboard.money.closing'),
            value: money(c.closing),
            href: buildDrilldownHref('/finance/journal', { to: c.to, account: '1100' })
          },
          {
            id: 'cashReceipts',
            label: t('dashboard.money.receipts'),
            value: money(c.receipts),
            tone: 'success',
            href: journalHref(data, '1100')
          },
          {
            id: 'cashPayments',
            label: t('dashboard.money.payments'),
            value: money(c.payments),
            href: journalHref(data, '1100')
          },
          {
            id: 'cashForecast',
            label: t('dashboard.money.forecast'),
            value: money(c.forecast30),
            sub: t('dashboard.money.forecastSub', { in: money(c.inflow30), out: money(c.outflow30) }),
            tone: c.forecast30 < 0 ? 'danger' : undefined
          },
          {
            id: 'overdueAr',
            label: t('dashboard.money.overdueAr'),
            value: money(c.overdueAr),
            tone: c.overdueAr > 0 ? 'danger' : undefined,
            href: buildDrilldownHref('/finance/invoices', { ...scopeSearch(data.scope), status: 'overdue' })
          }
        ]}
      />
      {c.companyWide && <p className="px-4 pb-3 text-xs text-fg-muted">{t('dashboard.filters.cashCompanyWide')}</p>}
    </Card>
  );
}

/** DASH-05 sales performance. */
export function SalesPerformanceCard({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const s = data.sales;
  const money = (v: number) => f.money(v, { compact: true });
  return (
    <Card>
      <CardHeader
        title={t('dashboard.money.salesTitle')}
        subtitle={t('dashboard.money.salesSub')}
        icon={<TargetIcon className="size-4 text-accent" />}
        action={<DrilldownLink route="/sales/pipeline" filters={scopeSearch(data.scope)} />}
      />
      <Figures
        cols={2}
        items={[
          {
            id: 'salesAchievement',
            label: t('dashboard.money.achieved'),
            value: money(s.achieved),
            sub: t('dashboard.money.ofTarget', { pct: f.percent(s.achievementPct), target: money(s.target) })
          },
          {
            id: 'weightedPipeline',
            label: t('dashboard.money.weighted'),
            value: money(s.weightedPipeline),
            sub: t('dashboard.money.openPipeline', { v: money(s.openPipeline) })
          },
          { id: 'winRate', label: t('dashboard.money.winRate'), value: f.percent(s.winRate) },
          { id: 'avgDealSize', label: t('dashboard.money.avgDeal'), value: money(s.avgDealSize) },
          {
            id: 'salesCycle',
            label: t('dashboard.money.cycle'),
            value: t('dashboard.money.days', { n: f.number(s.cycleDays) })
          }
        ]}
      />
    </Card>
  );
}

/** DASH-07 collections: due, overdue and the owner chasing each balance. */
export function CollectionsCard({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const name = useEmployeeName();
  const c = data.collections;
  const money = (v: number) => f.money(v, { compact: true });
  return (
    <Card>
      <CardHeader
        title={t('dashboard.money.collectionsTitle')}
        subtitle={t('dashboard.money.collectionsSub')}
        icon={<HandCoinsIcon className="size-4 text-accent" />}
        action={<DrilldownLink route="/finance/receivables" filters={scopeSearch(data.scope)} />}
      />
      <Figures
        cols={2}
        items={[
          { id: 'receivablesDue', label: t('dashboard.money.due'), value: money(c.due) },
          {
            id: 'overdueAr',
            label: t('dashboard.money.overdue'),
            value: money(c.overdue),
            tone: c.overdue > 0 ? 'danger' : undefined
          },
          {
            id: 'dso',
            label: t('dashboard.money.dso'),
            value: t('dashboard.money.days', { n: f.number(c.dso) })
          },
          { id: 'retentionHeld', label: t('dashboard.money.retention'), value: money(c.retention) },
          {
            id: 'disputedAr',
            label: t('dashboard.money.disputed'),
            value: money(c.disputed),
            sub: t('finance.inv.count', { n: f.number(c.disputedCount) }),
            tone: c.disputed > 0 ? 'danger' : undefined
          }
        ]}
      />
      {c.owners.length > 0 && (
        <table className="mx-5 mb-5 w-[calc(100%-2.5rem)] text-[13px]">
          <thead>
            <tr className="text-start text-xs text-fg-subtle">
              <th className="pb-1.5 text-start font-normal">{t('dashboard.money.owner')}</th>
              <th className="pb-1.5 text-end font-normal">{t('dashboard.money.outstanding')}</th>
              <th className="pb-1.5 text-end font-normal">{t('dashboard.money.overdue')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {c.owners.slice(0, 5).map((o) => (
              <tr key={o.employeeId || 'none'}>
                <td className="py-1.5">{o.employeeId ? name(o.employeeId, f.l) : t('dashboard.money.unassigned')}</td>
                <td className="py-1.5 text-end tabular-nums">{money(o.outstanding)}</td>
                <td className={`py-1.5 text-end tabular-nums ${o.overdue > 0 ? 'text-danger' : ''}`}>
                  {money(o.overdue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** DASH-06: project counts by health, delay days, forecast cost and budget variance, and the forecast finish. */
export function ProjectHealthCard({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeName = useEmployeeName();
  const h = data.projectHealth;
  const money = (v: number) => f.money(v, { compact: true });
  const signed = (v: number) => (v > 0 ? `+${money(v)}` : money(v));
  const scope = scopeSearch(data.scope);
  return (
    <Card>
      <CardHeader
        title={t('dashboard.health.title')}
        subtitle={t('dashboard.health.sub')}
        icon={<ActivityIcon className="size-4 text-accent" />}
        action={<DrilldownLink route="/projects" filters={{ ...scope, status: 'open' }} />}
      />
      <Figures
        items={[
          {
            id: 'projectHealth',
            label: t('dashboard.health.open'),
            value: f.number(h.open),
            sub: t('dashboard.health.split', {
              onTrack: f.number(h.onTrack),
              atRisk: f.number(h.atRisk),
              delayed: f.number(h.delayed),
              completed: f.number(h.completed)
            })
          },
          {
            id: 'delayDays',
            label: t('dashboard.health.delayDays'),
            value: f.number(h.delayDays),
            sub: t('dashboard.health.lateForecast', { n: f.number(h.lateForecast) }),
            tone: h.delayDays > 0 ? 'danger' : undefined
          },
          {
            id: 'eac',
            label: t('dashboard.health.eac'),
            value: money(h.eac),
            sub: t('dashboard.health.budgetOf', { budget: money(h.budget) })
          },
          {
            id: 'budgetVariance',
            label: t('dashboard.health.variance'),
            value: signed(h.variance),
            sub: t('dashboard.health.overBudget', { n: f.number(h.overBudget) }),
            tone: h.variance > 0 ? 'danger' : 'success'
          }
        ]}
      />
      {h.projects.length > 0 && (
        <div className="overflow-x-auto px-5 pb-5">
          <table className="w-full text-xs">
            <thead className="text-fg-subtle">
              <tr className="border-b border-line text-start">
                <th className="py-2 text-start font-medium">{t('dashboard.health.project')}</th>
                <th className="py-2 text-start font-medium">{t('dashboard.filters.pm')}</th>
                <th className="py-2 text-end font-medium">{t('common.progress')}</th>
                <th className="py-2 text-end font-medium">{t('dashboard.health.plannedEnd')}</th>
                <th className="py-2 text-end font-medium">{t('dashboard.health.forecastEnd')}</th>
                <th className="py-2 text-end font-medium">{t('dashboard.health.delay')}</th>
                <th className="py-2 text-end font-medium">{t('dashboard.health.variance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {h.projects.map((p) => (
                <tr key={p.id}>
                  <td className="py-2">
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: p.id }}
                      className="font-medium hover:text-accent hover:underline"
                    >
                      <span className="font-mono">{p.code}</span> · {f.l(p.title)}
                    </Link>
                    <Badge
                      className="ms-2"
                      tone={p.health === 'delayed' ? 'danger' : p.health === 'atRisk' ? 'warning' : 'neutral'}
                    >
                      {t(`status.${p.health}`)}
                    </Badge>
                  </td>
                  <td className="py-2">{employeeName(p.pmId, f.l) || '—'}</td>
                  <td className="py-2 text-end tabular-nums">{f.percent(p.progress)}</td>
                  <td className="py-2 text-end tabular-nums">{f.date(p.plannedEnd)}</td>
                  <td className="py-2 text-end tabular-nums">
                    {p.forecastEnd ? f.date(p.forecastEnd) : t('dashboard.health.noForecast')}
                  </td>
                  <td
                    className={`py-2 text-end tabular-nums ${p.delayDays > 0 || (p.slipDays ?? 0) > 0 ? 'text-danger' : ''}`}
                  >
                    {p.delayDays > 0
                      ? t('dashboard.daysLate', { n: f.number(p.delayDays) })
                      : p.slipDays !== null && p.slipDays > 0
                        ? t('dashboard.health.slip', { n: f.number(p.slipDays) })
                        : '—'}
                  </td>
                  <td className={`py-2 text-end tabular-nums ${p.variance > 0 ? 'text-danger' : ''}`}>
                    {signed(p.variance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
