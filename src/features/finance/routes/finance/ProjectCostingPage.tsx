import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { WalletIcon } from 'lucide-react';
import type { Project } from '../../../../types/operations';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { TARGET_MARGIN } from '../../../../utils/finance';
import { financials } from '../../../../utils/projects';
import { DataTable } from '../../../../components/ui/DataTable';
import { Dialog } from '../../../../components/ui/Dialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useProjects, useCostPostings } from '../../../operations/api';
import { ProjectFinancialCard } from '../../components/ProjectFinancialCard';
import { ProjectProfitabilityPanel } from '../../components/ProjectProfitabilityPanel';
import { page } from '../../../../lib/layout';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { byId, byCode } from './shared';

export function ProjectCostingPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Project>();
  const { data, isLoading, isError, refetch } = useProjects();
  const postings = useCostPostings();
  const details = useOpenRecord(data, byId, { keys: byCode });
  const viewing = details.record;
  const costs = postings.data ?? [];
  const fin = (p: Project) => financials(p, costs);
  const rows = data ?? [];
  const below = rows.filter((p) => p.status !== 'planning' && fin(p).margin < TARGET_MARGIN).length;

  const columns = useMemo<ColumnDef<Project>[]>(
    () => [
      k.code(t('projects.col.code'), (r) => r.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.title), true),
      k.money('value', t('fin.contract'), (r) => r.value),
      k.money('material', t('fin.material'), (r) => fin(r).material),
      k.money('labor', t('fin.labor'), (r) => fin(r).labor),
      k.money('other', t('fin.other'), (r) => fin(r).other),
      k.money('received', t('fin.received'), (r) => r.received),
      k.percent('margin', t('fin.margin'), (r) => fin(r).margin)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, costs]
  );

  return (
    <div className={page}>
      <PageHeader title={t('finance.costing.title')} description={t('finance.costing.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('projects.title'), value: f.number(rows.length) },
          {
            label: t('finance.costing.below'),
            value: f.number(below),
            sub: t('finance.status.target', { pct: f.percent(TARGET_MARGIN) })
          },
          {
            label: t('fin.material'),
            value: f.money(
              rows.reduce((s, p) => s + fin(p).material, 0),
              { compact: true }
            )
          },
          {
            label: t('fin.received'),
            value: f.money(
              rows.reduce((s, p) => s + p.received, 0),
              { compact: true }
            )
          }
        ]}
      />

      <DataTable<Project>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading || postings.isLoading}
        isError={isError || postings.isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="project-costing"
        exportTitle={t('finance.costing.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('projects.search')}
        onRowClick={details.open}
        emptyState={<EmptyState icon={WalletIcon} title={t('projects.emptyTitle')} />}
      />

      <Dialog open={viewing !== null} onClose={details.close} size="xl" title={viewing ? f.l(viewing.title) : ''}>
        {viewing && (
          <div className="space-y-4">
            <ProjectFinancialCard project={viewing} postings={costs} />
            <ProjectProfitabilityPanel projectId={viewing.id} title={`${viewing.code} · ${f.l(viewing.title)}`} />
          </div>
        )}
      </Dialog>
    </div>
  );
}
