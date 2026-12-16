import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { HistoryIcon, TargetIcon } from 'lucide-react';
import type { Project } from '../../../../types/operations';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Link } from '@tanstack/react-router';
import { type BudgetUsage, budgetUsage } from '../../budgetUsage';
import { HistoryDialog } from '../../../projects/components/HistoryDialog';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useProjects, useCostPostings, usePurchaseOrders } from '../../../operations/api';
import { ProjectProfitabilityPanel } from '../../components/ProjectProfitabilityPanel';
import { page } from '../../../../lib/layout';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../../components/ui/RecordDetails';

/** Budget usage per project (proposal p.12); figures from budgetUsage (features/finance/budgetUsage.ts). */
interface BudgetRow extends BudgetUsage {
  project: Project;
  spent: number;
}

export function BudgetControlPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<BudgetRow>();
  const { data, isLoading, isError, refetch } = useProjects();
  const postings = useCostPostings();
  const orders = usePurchaseOrders();
  const [history, setHistory] = useState<Project | null>(null);

  const rows = useMemo<BudgetRow[]>(
    () =>
      (data ?? [])
        .filter((p) => p.status !== 'completed')
        .map((project) => {
          // Committed = approved purchase orders not yet delivered (the same figure as the budget-overrun risk).
          const usage = budgetUsage(project, postings.data ?? [], orders.data ?? []);
          return { ...usage, project, spent: usage.actual };
        }),
    [data, postings.data, orders.data]
  );
  // Completed projects are not on the list, but a link to one still opens its figures.
  const allRows = useMemo<BudgetRow[] | undefined>(
    () =>
      data?.map((project) => {
        const usage = budgetUsage(project, postings.data ?? [], orders.data ?? []);
        return { ...usage, project, spent: usage.actual };
      }),
    [data, postings.data, orders.data]
  );
  const details = useOpenRecord(allRows, budgetRowId, { keys: budgetRowCode });
  const b = details.record;

  const columns = useMemo<ColumnDef<BudgetRow>[]>(
    () => [
      k.code(t('projects.col.code'), (r) => r.project.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.project.title), true),
      k.money('baseline', t('budget.baseline'), (r) => r.baseline),
      k.money('changes', t('budget.approvedChanges'), (r) => r.approvedChanges),
      k.money('budget', t('budget.current'), (r) => r.budget),
      k.money('spent', t('projects.budget.actual'), (r) => r.spent),
      k.money('varianceBaseline', t('budget.varianceBaseline'), (r) => r.baseline - r.spent),
      k.money('varianceCurrent', t('budget.varianceCurrent'), (r) => r.budget - r.spent),
      {
        ...k.money('committed', t('finance.budget.committed'), (r) => r.committed),
        cell: ({ row }) =>
          row.original.openOrders ? (
            <Link
              to="/procurement/orders"
              search={{ project: row.original.project.id, status: 'open' }}
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-accent hover:underline"
            >
              {f.money(row.original.committed, { compact: true })}
            </Link>
          ) : (
            <span className="font-medium">{f.money(row.original.committed, { compact: true })}</span>
          )
      },
      k.money('left', t('finance.budget.left'), (r) => r.budget - r.spent - r.committed),
      k.money('eac', t('costCodes.eac'), (r) => r.eac),
      k.money('forecastVariance', t('costCodes.variance'), (r) => r.forecastVariance),
      k.progress('used', t('projects.budget.used'), (r) => r.usedPct),
      k.progress('progress', t('budUse.progress'), (r) => r.progress),
      k.percent('gap', t('budUse.gap'), (r) => r.gap),
      k.label(
        'state',
        t('finance.inv.status'),
        (r) => r.state,
        (r) => t(`finance.budget.${r.state}`)
      ),
      k.actions((r) => (
        <Button size="xs" variant="secondary" icon={<HistoryIcon />} onClick={() => setHistory(r.project)}>
          {t('history.open')}
        </Button>
      ))
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader title={t('finance.budget.title')} description={t('finance.budget.subtitle')} />
      {history && (
        <HistoryDialog
          open
          projectId={history.id}
          title={`${history.code} · ${f.l(history.title)}`}
          onClose={() => setHistory(null)}
        />
      )}
      <StatTiles
        isLoading={isLoading}
        tiles={(['ok', 'near', 'over'] as const)
          .map((s) => ({ label: t(`finance.budget.${s}`), value: f.number(rows.filter((r) => r.state === s).length) }))
          .concat({ label: t('common.total'), value: f.number(rows.length) })}
      />

      <DataTable<BudgetRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.project.id}
        isLoading={isLoading || postings.isLoading}
        isError={isError || postings.isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        onRowClick={details.open}
        exportName="budget-control"
        exportTitle={t('finance.budget.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('projects.search')}
        filters={[
          {
            columnId: 'state',
            label: t('finance.inv.status'),
            options: ['ok', 'near', 'over'].map((v) => ({ value: v, label: t(`finance.budget.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={TargetIcon} title={t('projects.emptyTitle')} />}
      />
      {b && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${b.project.code} · ${f.l(b.project.title)}`}
          subtitle={t(`finance.budget.${b.state}`)}
          fields={[
            { label: t('budget.baseline'), value: f.money(b.baseline) },
            { label: t('budget.approvedChanges'), value: f.money(b.approvedChanges) },
            { label: t('budget.current'), value: f.money(b.budget) },
            { label: t('projects.budget.actual'), value: f.money(b.spent) },
            { label: t('finance.budget.committed'), value: f.money(b.committed) },
            { label: t('finance.budget.left'), value: f.money(b.budget - b.spent - b.committed) },
            { label: t('budget.varianceBaseline'), value: f.money(b.baseline - b.spent) },
            { label: t('budget.varianceCurrent'), value: f.money(b.budget - b.spent) },
            { label: t('costCodes.eac'), value: f.money(b.eac) },
            { label: t('costCodes.variance'), value: f.money(b.forecastVariance) },
            { label: t('projects.budget.used'), value: f.percent(b.usedPct) },
            { label: t('budUse.progress'), value: f.percent(b.progress) },
            { label: t('budUse.gap'), value: f.percent(b.gap) }
          ]}
          links={[
            { label: b.project.code, to: `/projects/${encodeURIComponent(b.project.id)}` },
            ...(b.openOrders
              ? [
                  {
                    label: t('finDetails.openOrders'),
                    to: `/procurement/orders?project=${encodeURIComponent(b.project.id)}&status=open`
                  }
                ]
              : [])
          ]}
          actions={
            <Button size="sm" variant="secondary" icon={<HistoryIcon />} onClick={() => setHistory(b.project)}>
              {t('history.open')}
            </Button>
          }
        >
          <ProjectProfitabilityPanel projectId={b.project.id} title={`${b.project.code} · ${f.l(b.project.title)}`} />
        </RecordDetails>
      )}
    </div>
  );
}

const budgetRowId = (r: BudgetRow) => r.project.id;
const budgetRowCode = (r: BudgetRow) => [r.project.code];
