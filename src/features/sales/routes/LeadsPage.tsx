import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useAppDispatch } from '../../../store';
import { openDialog } from '../../../store/uiSlice';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Button } from '../../../components/ui/Button';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useLeads } from '../../handoff/api';
import { Dialog } from '../../../components/ui/Dialog';
import { mayCall } from '../../../lib/accessPolicy';
import { LeadScoringForm } from '../components/LeadScoringForm';
import { LeadsTable } from '../components/LeadsTable';
import { isLeadFollowUpOverdue } from '../followUpAging';
import { FilterChips } from '../../../components/ui/FilterChips';
import { matchesSalesSearch, parseLeadsSearch } from '../../../lib/drilldownSearch';
import { useSalesDrilldown } from '../useSalesDrilldown';

export function LeadsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const { can, ownDataOnly, role } = usePermission();
  const [scoring, setScoring] = useState(false);
  const inScope = useDataScope();
  const { data, isLoading, isError, refetch } = useLeads();
  const drill = useSalesDrilldown(parseLeadsSearch);
  const scoped = useMemo(() => data?.filter(inScope), [data, inScope]);
  const rows = useMemo(
    () => (data ?? []).filter((r) => inScope(r) && matchesSalesSearch(r, drill.search)),
    [data, inScope, drill.search]
  );
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const overdue = rows.filter((r) => isLeadFollowUpOverdue(r)).length;
  const canCreate = can('sales', 'create') || can('marketing', 'create');
  const newLead = (
    <Button
      variant="primary"
      size="sm"
      icon={<PlusIcon />}
      onClick={() => dispatch(openDialog('newLead'))}
      disabledReason={canCreate ? undefined : t('common.noPermission')}
    >
      {t('quick.newLead')}
    </Button>
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('leads.title')}
        description={ownDataOnly ? t('leads.subtitleOwn') : t('leads.subtitle')}
        actions={
          <>
            {mayCall(role, 'insights', 'setLeadScoring', false) && (
              <Button size="sm" icon={<SlidersHorizontalIcon />} onClick={() => setScoring(true)}>
                {t('settings.leads.title')}
              </Button>
            )}
            {newLead}
          </>
        }
      />
      <FilterChips chips={drill.chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.new'), value: f.number(count('new')), sub: t('leads.tileNew') },
          { label: t('status.assigned'), value: f.number(count('assigned')), sub: t('leads.tileAssigned') },
          { label: t('status.converted'), value: f.number(count('converted')), sub: t('leads.tileConverted') },
          { label: t('leads.tileOverdue'), value: f.number(overdue), sub: t('leads.tileOverdueSub') },
          {
            label: t('leads.rate'),
            value: f.percent(rows.length ? (count('converted') / rows.length) * 100 : 0, 1),
            sub: t('leads.rateSub')
          }
        ]}
      />

      <LeadsTable
        rows={rows}
        allRows={scoped}
        drillCode={drill.search.code}
        onClearFilters={drill.clear}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="leads"
        exportTitle={t('leads.title')}
        emptyAction={newLead}
      />
      <Dialog open={scoring} onClose={() => setScoring(false)} title={t('settings.leads.title')}>
        <LeadScoringForm canEdit onSaved={() => setScoring(false)} />
      </Dialog>
    </div>
  );
}
