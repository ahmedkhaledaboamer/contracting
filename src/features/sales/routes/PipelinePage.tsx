import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KanbanIcon, PlusIcon, SearchIcon, SearchXIcon } from 'lucide-react';
import { useAppDispatch } from '../../../store';
import { openDialog } from '../../../store/uiSlice';

import { useStageById } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Badge } from '../../../components/ui/Badge';
import { useDeals } from '../api';
import { PipelineBoard } from '../components/PipelineBoard';
import { useClientById, useSalesEngineerList } from '../../../hooks/useLookups';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { matchesPipelineSearch, parsePipelineSearch } from '../../../lib/drilldownSearch';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { useScopeChips, useScopeLookups } from '../../../hooks/useScopeDrilldown';

export function PipelinePage() {
  const clientById = useClientById();
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const { can, ownDataOnly } = usePermission();
  const inScope = useDataScope();
  const { data, isLoading, isError, refetch } = useDeals();
  const [owner, setOwner] = useState('all');
  const [query, setQuery] = useState('');
  const canEdit = can('sales', 'edit');
  const drill = useDrilldownSearch(parsePipelineSearch);
  const lookups = useScopeLookups();
  const scopeChips = useScopeChips(drill.search, ['owner']);
  // Probabilities from Settings › Fixed lists weight the forecast.
  const stageById = useStageById();
  const chips: FilterChip[] = [
    ...(drill.search.stage
      ? [{ key: 'stage', label: t('drill.stage'), value: f.l(stageById[drill.search.stage].label) }]
      : []),
    ...(drill.search.owner
      ? [
          {
            key: 'owner',
            label: t('drill.owner'),
            value: f.l(salesEngineers.find((e) => e.id === drill.search.owner)?.name) || drill.search.owner
          }
        ]
      : []),
    ...(drill.search.campaign
      ? [
          {
            key: 'campaign',
            label: t('drill.campaign'),
            value: drill.search.campaign === 'any' ? t('drill.anyCampaign') : drill.search.campaign
          }
        ]
      : []),
    ...scopeChips
  ];

  const scoped = useMemo(() => data?.filter(inScope), [data, inScope]);
  const deals = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter((d) => {
      if (!inScope(d)) return false;
      if (!matchesPipelineSearch(d, drill.search, lookups)) return false;
      if (!ownDataOnly && owner !== 'all' && d.ownerId !== owner) return false;
      if (!q) return true;
      const c = clientById(d.clientId);
      return [d.code, d.title.en, d.title.ar, c?.name.en, c?.name.ar].some((v) => v?.toLowerCase().includes(q));
    });
  }, [data, owner, query, ownDataOnly, inScope, clientById, drill.search, lookups]);

  const stats = useMemo(() => {
    // Imported (migrated) deals stay on the board but count in no pipeline figure.
    const live = deals.filter((d) => !d.migrated);
    const open = live.filter((d) => (stageById[d.stage]?.kind ?? 'open') === 'open');
    const val = (list: typeof deals) => list.reduce((s, d) => s + d.value, 0);
    const weighted = open.reduce((s, d) => s + (d.value * (stageById[d.stage]?.probability ?? 0)) / 100, 0);
    const won = live.filter((d) => d.stage === 'won' || d.stage === 'handover');
    const lost = live.filter((d) => d.stage === 'lost');
    const winRate = won.length + lost.length ? (won.length / (won.length + lost.length)) * 100 : 0;
    return { open: val(open), weighted, won: val(won), winRate, openCount: open.length };
  }, [deals, stageById]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-5 p-4 pb-4 sm:p-6 lg:p-8 lg:pb-5">
        <PageHeader
          title={t('pipeline.title')}
          description={ownDataOnly ? t('pipeline.subtitleOwn') : t('pipeline.subtitle')}
          actions={
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => dispatch(openDialog('newLead'))}
              disabledReason={!can('sales', 'create') ? t('common.noPermission') : undefined}
            >
              {t('quick.newLead')}
            </Button>
          }
        />

        <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'stage')} onClear={drill.clear} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              label: t('pipeline.openValue'),
              value: f.money(stats.open, { compact: true }),
              sub: t('pipeline.openDeals', { n: f.number(stats.openCount) })
            },
            {
              label: t('pipeline.weightedForecast'),
              value: f.money(stats.weighted, { compact: true }),
              sub: t('pipeline.byProbability')
            },
            {
              label: t('pipeline.wonValue'),
              value: f.money(stats.won, { compact: true }),
              sub: t('pipeline.includesHandover')
            },
            { label: t('pipeline.winRate'), value: f.percent(stats.winRate, 1), sub: t('pipeline.wonVsLost') }
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
              <p className="text-xs text-fg-subtle">{s.label}</p>
              {isLoading ? (
                <Skeleton className="mt-2 h-6 w-24" />
              ) : (
                <p className="mt-1 text-lg font-semibold tabular-nums">{s.value}</p>
              )}
              <p className="text-[11px] text-fg-subtle">{s.sub}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              icon={<SearchIcon />}
              className="h-8"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pipeline.search')}
              aria-label={t('pipeline.search')}
            />
          </div>
          {!ownDataOnly && (
            <Select
              aria-label={t('pipeline.owner')}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="h-8 text-[13px]"
            >
              <option value="all">{t('pipeline.allEngineers')}</option>
              {salesEngineers.map((e) => (
                <option key={e.id} value={e.id}>
                  {f.l(e.name)}
                </option>
              ))}
            </Select>
          )}
          {!canEdit && <Badge tone="warning">{t('pipeline.readOnly')}</Badge>}
          <p className="ms-auto hidden text-xs text-fg-subtle lg:block">{t('pipeline.dragHint')}</p>
        </div>
      </div>

      <div className="min-h-[520px] flex-1">
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="flex gap-3 overflow-hidden px-4 sm:px-6 lg:px-8">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="w-[280px] shrink-0 space-y-2 rounded-xl border border-line bg-surface-2/40 p-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
                {Array.from({ length: 3 }).map((__, j) => (
                  <Skeleton key={j} className="h-28 w-full rounded-lg" />
                ))}
              </div>
            ))}
          </div>
        ) : deals.length === 0 && (scoped?.length ?? 0) > 0 ? (
          // There are deals; the search or a filter matches none of them.
          <EmptyState
            icon={SearchXIcon}
            title={t('table.noResults')}
            description={t('table.noResultsBody')}
            action={
              <Button
                size="sm"
                onClick={() => {
                  setQuery('');
                  setOwner('all');
                  drill.clear();
                }}
              >
                {t('table.clearFilters')}
              </Button>
            }
          />
        ) : deals.length === 0 ? (
          <EmptyState
            icon={KanbanIcon}
            title={t('pipeline.emptyTitle')}
            description={t('pipeline.emptyBody')}
            action={
              <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => dispatch(openDialog('newLead'))}>
                {t('quick.newLead')}
              </Button>
            }
          />
        ) : (
          <PipelineBoard deals={deals} allDeals={scoped} canEdit={canEdit} />
        )}
      </div>
    </div>
  );
}
