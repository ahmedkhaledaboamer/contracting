import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Input } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { insightsRepository } from '../repository';
import { useFormat } from '../../../lib/format';
import { budgetReportKeys } from '../../../lib/api/queryKeys';
import { cn } from '../../../lib/cn';

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The current month so far. */
function thisMonth() {
  const now = new Date();
  return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDay(now) };
}

/** RPT-01: a period against the one before it, and each open project's cost against its budget. */
export function BudgetReportCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const [period, setPeriod] = useState(thisMonth);
  const valid = period.from !== '' && period.to !== '' && period.from <= period.to;
  const { data, isError, refetch } = useQuery({
    queryKey: budgetReportKeys.list(period),
    queryFn: ({ signal }) => insightsRepository.budgetReport(period, signal),
    enabled: valid
  });
  const cell = 'px-4 py-2 text-end tabular-nums';
  const head = 'px-4 py-2 text-end font-medium';
  const projects = data ? [...data.projects].sort((a, b) => b.usedPercent - a.usedPercent) : [];

  return (
    <Card>
      <CardHeader title={t('insights.budget.title')} subtitle={t('insights.budget.subtitle')} />
      <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2 lg:max-w-md">
        <Field label={t('insights.budget.from')} htmlFor="budget-from">
          <Input
            id="budget-from"
            type="date"
            value={period.from}
            invalid={!valid}
            onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
          />
        </Field>
        <Field label={t('insights.budget.to')} htmlFor="budget-to">
          <Input
            id="budget-to"
            type="date"
            value={period.to}
            invalid={!valid}
            onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
          />
        </Field>
      </div>
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="mx-5 mb-5 h-40 rounded-xl" />
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead className="bg-surface-2 text-xs text-fg-muted">
              <tr>
                <th className="px-4 py-2 text-start font-medium">{t('insights.budget.company')}</th>
                <th className={head}>{t('insights.budget.actual')}</th>
                <th className={head}>{t('insights.budget.previous')}</th>
                <th className={head}>{t('insights.budget.change')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.company.map((row) => (
                <tr key={row.key}>
                  <td className="px-4 py-2 text-start">{t(`insights.budget.line.${row.key}`)}</td>
                  <td className={cell}>{f.money(row.actual)}</td>
                  <td className={cell}>{f.money(row.previous)}</td>
                  <td className={cell}>{f.money(row.change)}</td>
                </tr>
              ))}
            </tbody>
            <thead className="border-t border-line bg-surface-2 text-xs text-fg-muted">
              <tr>
                <th className="px-4 py-2 text-start font-medium">{t('insights.budget.projects')}</th>
                <th className={head}>{t('insights.budget.actual')}</th>
                <th className={head}>{t('insights.budget.budget')}</th>
                <th className={head}>{t('insights.budget.left')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {projects.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2 text-start">
                    {row.code} · {f.l(row.title)}
                    <span className="ms-2 text-xs text-fg-subtle">
                      {t('insights.budget.used', { n: f.number(row.usedPercent) })}
                    </span>
                  </td>
                  <td className={cell}>{f.money(row.actual)}</td>
                  <td className={cell}>{f.money(row.budget)}</td>
                  <td className={cn(cell, row.left < 0 && 'text-danger')}>{f.money(row.left)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className="px-4 py-2 text-start">{t('insights.budget.total')}</td>
                <td className={cell}>{f.money(data.totals.actual)}</td>
                <td className={cell}>{f.money(data.totals.budget)}</td>
                <td className={cell}>{f.money(data.totals.left)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
