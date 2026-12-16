import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon } from 'lucide-react';
import type { CostCategoryView, CostLine, ProjectProfitabilityView } from '../../projects/costing';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useProjectProfitability } from '../../projects/costingApi';
import { HistoryButton } from '../../projects/components/HistoryDialog';

/**
 * Project profitability: contract value, recognised revenue, cost by category with every line linked to its source
 * record, gross profit and margin, and the variance against the frozen baseline and the current budget.
 */
export function ProjectProfitabilityPanel({ projectId, title }: { projectId: string; title: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useProjectProfitability(projectId);
  if (isError)
    return (
      <Card>
        <ErrorState onRetry={() => void refetch()} />
      </Card>
    );
  if (isLoading || !data) return <Skeleton className="h-64 rounded-xl" />;
  const money = (v: number) => f.money(v);
  const variance = (v: number) => (
    <span className={cn('tabular-nums', v < 0 ? 'text-danger' : 'text-success')}>{money(v)}</span>
  );
  const headline: [string, string, string?][] = [
    [t('fin.contract'), money(data.contractValue)],
    [
      t('fin.recognized'),
      money(data.recognizedRevenue),
      t('fin.recognizedNote', { pct: f.percent(data.approvedProgress) })
    ],
    [t('profit.totalCost'), money(data.totalCost)],
    [t('profit.grossProfit'), money(data.grossProfit), t('profit.marginOf', { pct: f.percent(data.margin, 1) })]
  ];
  return (
    <Card>
      <CardHeader
        title={t('profit.title')}
        subtitle={t('profit.subtitle')}
        action={<HistoryButton projectId={projectId} title={title} />}
      />
      <dl className="mx-5 mb-4 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {headline.map(([label, value, note]) => (
          <div key={label} className="bg-surface px-3.5 py-3">
            <dt className="text-xs text-fg-subtle">{label}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">{value}</dd>
            {note && <dd className="mt-0.5 text-[11px] leading-snug text-fg-subtle">{note}</dd>}
          </div>
        ))}
      </dl>
      <div className="mx-5 mb-4 overflow-hidden rounded-lg border border-line text-[13px]">
        <div className="grid grid-cols-[1fr_auto_auto] gap-4 bg-surface-2 px-3.5 py-2 text-xs font-medium text-fg-subtle">
          <span>{t('profit.category')}</span>
          <span className="w-28 text-end">{t('profit.budget')}</span>
          <span className="w-28 text-end">{t('profit.actual')}</span>
        </div>
        {data.categories.map((c) => (
          <CategoryRow key={c.key} category={c} />
        ))}
        <div className="grid grid-cols-[1fr_auto_auto] gap-4 border-t border-line bg-surface-2 px-3.5 py-2 font-semibold">
          <span>{t('common.total')}</span>
          <span className="w-28 text-end tabular-nums">{money(data.baseline)}</span>
          <span className="w-28 text-end tabular-nums">{money(data.totalCost)}</span>
        </div>
      </div>
      <CostCodeTable data={data} />
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-5 pb-5 text-[13px] lg:grid-cols-5">
        <div>
          <dt className="text-xs text-fg-subtle">{t('budget.baseline')}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{money(data.baseline)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">{t('budget.approvedChanges')}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{money(data.approvedChanges)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">{t('budget.current')}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{money(data.currentBudget)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">{t('budget.varianceBaseline')}</dt>
          <dd className="mt-0.5 font-semibold">{variance(data.varianceVsBaseline)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">{t('budget.varianceCurrent')}</dt>
          <dd className="mt-0.5 font-semibold">{variance(data.varianceVsCurrent)}</dd>
        </div>
      </dl>
    </Card>
  );
}

/** FIN-05: estimated, budgeted, committed, actual and forecast-at-completion cost per cost code. */
function CostCodeTable({ data }: { data: ProjectProfitabilityView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v);
  const over = (v: number) => (
    <span className={cn('tabular-nums', v > 0.004 ? 'text-danger' : 'text-success')}>
      {v > 0 ? `+${money(v)}` : money(v)}
    </span>
  );
  const cols = ['estimate', 'budget', 'committed', 'actual', 'eac', 'variance'] as const;
  return (
    <div className="mx-5 mb-4 overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-[13px]" aria-label={t('costCodes.title')}>
        <caption className="bg-surface-2 px-3.5 py-2 text-start text-xs font-semibold">{t('costCodes.title')}</caption>
        <thead className="bg-surface-2 text-xs text-fg-subtle">
          <tr>
            <th className="px-3.5 py-2 text-start font-medium">{t('costCodes.code')}</th>
            {cols.map((c) => (
              <th key={c} className="px-3.5 py-2 text-end font-medium">
                {t(`costCodes.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.costCodes.map((r) => (
            <tr key={r.key}>
              <td className="px-3.5 py-2">
                <span className="font-mono text-xs text-fg-subtle">{r.costCode}</span> {t(`profit.cat.${r.key}`)}
              </td>
              <td className="px-3.5 py-2 text-end tabular-nums text-fg-muted">{money(r.estimate)}</td>
              <td className="px-3.5 py-2 text-end tabular-nums">{money(r.budget)}</td>
              <td className="px-3.5 py-2 text-end tabular-nums">{money(r.committed)}</td>
              <td className="px-3.5 py-2 text-end tabular-nums">{money(r.actual)}</td>
              <td className="px-3.5 py-2 text-end tabular-nums font-medium">{money(r.eac)}</td>
              <td className="px-3.5 py-2 text-end">{over(r.variance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line bg-surface-2 font-semibold">
          <tr>
            <td className="px-3.5 py-2">{t('common.total')}</td>
            <td className="px-3.5 py-2 text-end tabular-nums">{money(data.forecast.estimate)}</td>
            <td className="px-3.5 py-2 text-end tabular-nums">{money(data.forecast.budget)}</td>
            <td className="px-3.5 py-2 text-end tabular-nums">{money(data.forecast.committed)}</td>
            <td className="px-3.5 py-2 text-end tabular-nums">{money(data.forecast.actual)}</td>
            <td className="px-3.5 py-2 text-end tabular-nums">{money(data.forecast.eac)}</td>
            <td className="px-3.5 py-2 text-end">{over(data.forecast.variance)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="px-3.5 py-2 text-[11px] text-fg-subtle">{t('costCodes.note')}</p>
    </div>
  );
}

function CategoryRow({ category }: { category: CostCategoryView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid w-full grid-cols-[1fr_auto_auto] items-center gap-4 px-3.5 py-2 text-start hover:bg-surface-2"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <ChevronDownIcon className={cn('size-3.5 transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
          {t(`profit.cat.${category.key}`)}
          <span className="text-xs font-normal text-fg-subtle">
            {t('profit.lines', { n: f.number(category.lines.length) })}
          </span>
        </span>
        <span className="w-28 text-end tabular-nums text-fg-muted">{f.money(category.budget)}</span>
        <span className="w-28 text-end tabular-nums">{f.money(category.actual)}</span>
      </button>
      {open && (
        <ul className="divide-y divide-line bg-surface-2/50">
          {category.lines.length === 0 && <li className="px-9 py-2 text-xs text-fg-subtle">{t('profit.noLines')}</li>}
          {category.lines.map((line) => (
            <CostLineRow key={line.id} line={line} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CostLineRow({ line }: { line: CostLine }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const details = [
    line.date ? f.date(line.date) : undefined,
    line.employeeId ? f.l(employeeById(line.employeeId)?.name) : undefined,
    line.hours !== undefined && line.rate !== undefined
      ? t('profit.hours', { hours: f.number(line.hours), rate: f.money(line.rate) })
      : undefined,
    line.description ? f.l(line.description) : undefined,
    line.reference
  ].filter(Boolean);
  return (
    <li className="grid grid-cols-[1fr_auto] gap-4 px-9 py-1.5 text-[12.5px]">
      <span className="min-w-0">
        <span className="me-2 text-fg-subtle">{t(`profit.source.${line.sourceType}`)}</span>
        {line.href ? (
          <Link to={line.href} className="font-mono text-accent hover:underline">
            {line.code}
          </Link>
        ) : (
          <span className="font-mono">{line.code}</span>
        )}
        {details.length > 0 && <span className="ms-2 text-fg-subtle">· {details.join(' · ')}</span>}
      </span>
      <span className="tabular-nums">{f.money(line.amount)}</span>
    </li>
  );
}
