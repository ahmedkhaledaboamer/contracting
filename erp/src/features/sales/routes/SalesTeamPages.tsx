import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { PencilLineIcon, TargetIcon, UsersIcon } from 'lucide-react';
import type { Employee } from '../../../types/domain';
import { branches } from '../../../config/cities';

import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatTiles } from '../../../components/ui/StatTiles';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { useSalesTeam, useSetTarget } from '../recordsApi';
import { useDealList, useFeature, useQuotationList } from '../../../hooks/useLookups';
import { targetSchema } from '../schemas';
import { salesEngineerStats } from '../engineerStats';
import { SalesEngineerDetails } from '../components/SalesEngineerDetails';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { useSalesTargets } from '../../settings/useSettingsApi';
import { monthOf, resolveTargets } from '../../settings/targetsEngine';
import { useProfiles } from '../../backoffice/api';

const stats = salesEngineerStats;
const employeeId = (e: Employee) => e.id;

export function SalesTargetsPage() {
  const branchesOn = useFeature('multiBranch');
  const { t } = useTranslation();
  const f = useFormat();
  const { can, ownDataOnly, user } = usePermission();
  const k = useColumnKit<Employee>();
  const { data, isLoading, isError, refetch } = useSalesTeam();
  const setTarget = useSetTarget();
  const [editing, setEditing] = useState<Employee | null>(null);
  const canSet = can('sales', 'approve');
  // Targets come from Settings › Targets: an engineer's own for this month, otherwise the defaults.
  const { data: targetSettings } = useSalesTargets();
  const sourceOf = useMemo(() => {
    const month = monthOf(new Date());
    return (id: string) => (targetSettings ? resolveTargets(targetSettings, id, month).source : undefined);
  }, [targetSettings]);
  const rows = useMemo(
    () => (data ?? []).filter((e) => !ownDataOnly || e.id === user.id),
    [data, ownDataOnly, user.id]
  );
  const details = useOpenRecord(data ? rows : undefined, employeeId);
  // The sales target written in the employee's contract (HR profile), shown only: commission and salary ignore it.
  const { data: profiles } = useProfiles();
  const contractTargetOf = useMemo(() => {
    const byId = new Map((profiles ?? []).map((p) => [p.employeeId, p.salesTarget]));
    return (id: string) => byId.get(id);
  }, [profiles]);
  const target = rows.reduce((s, e) => s + (e.monthlyTarget ?? 0), 0);
  const achieved = rows.reduce((s, e) => s + (e.achieved ?? 0), 0);
  const pct = (e: Employee) => (e.monthlyTarget ? ((e.achieved ?? 0) / e.monthlyTarget) * 100 : 0);

  const columns = useMemo<ColumnDef<Employee>[]>(
    () => [
      k.employee('engineer', t('targets.col.engineer'), (r) => r.id),
      // GEN-02: the branch only while Settings › Features has several branches on.
      ...(branchesOn
        ? [
            k.label(
              'branch',
              t('targets.col.branch'),
              (r) => r.branch,
              (r) => f.l(branches.find((b) => b.id === r.branch)?.name ?? { en: '', ar: '' })
            )
          ]
        : []),
      k.money('target', t('targets.col.target'), (r) => r.monthlyTarget ?? 0),
      k.label(
        'contractTarget',
        t('hr.terms.contractTarget'),
        (r) => String(contractTargetOf(r.id)?.amount ?? ''),
        (r) => {
          const target = contractTargetOf(r.id);
          return target ? `${f.money(target.amount)} · ${t(`hr.terms.period.${target.period}`)}` : '';
        }
      ),
      k.label(
        'uses',
        t('settings.targets.uses'),
        (r) => sourceOf(r.id) ?? '',
        (r) => {
          const source = sourceOf(r.id);
          return source ? t(`settings.targets.source.${source}`) : '';
        }
      ),
      k.money('achieved', t('targets.col.achieved'), (r) => r.achieved ?? 0),
      {
        id: 'progress',
        accessorFn: pct,
        header: t('targets.col.progress'),
        meta: { label: t('targets.col.progress'), exportValue: (r) => Math.round(pct(r)) },
        cell: ({ getValue }) => {
          const v = getValue<number>();
          return (
            <div className="flex min-w-[160px] items-center gap-2">
              <ProgressBar
                value={v}
                tone={v >= 100 ? 'success' : v >= 80 ? 'primary' : 'warning'}
                label={t('targets.col.progress')}
              />
              <span className="w-10 text-end text-xs tabular-nums">{f.percent(v)}</span>
            </div>
          );
        }
      },
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          disabledReason={canSet ? undefined : t('common.noPermission')}
          onClick={() => setEditing(r)}
        >
          {t('targets.edit')}
        </Button>
      ))
    ],

    [k, f, t, canSet, sourceOf, branchesOn, contractTargetOf]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('targets.title')}
        description={ownDataOnly ? t('targets.subtitleOwn') : t('targets.subtitle')}
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('targets.col.target'),
            value: f.money(target, { compact: true }),
            sub: t('dashboard.thisMonth')
          },
          {
            label: t('targets.col.achieved'),
            value: f.money(achieved, { compact: true }),
            sub: t('dashboard.thisMonth')
          },
          { label: t('targets.col.progress'), value: f.percent(target ? (achieved / target) * 100 : 0, 1) },
          { label: t('targets.gap'), value: f.money(Math.max(0, target - achieved), { compact: true }) }
        ]}
      />

      <DataTable<Employee>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="sales-targets"
        exportTitle={t('targets.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('targets.search')}
        onRowClick={details.open}
        filters={
          branchesOn
            ? [
                {
                  columnId: 'branch',
                  label: t('targets.col.branch'),
                  options: branches.map((b) => ({ value: b.id, label: f.l(b.name) }))
                }
              ]
            : []
        }
        emptyState={<EmptyState icon={TargetIcon} title={t('targets.emptyTitle')} />}
      />

      {details.record && (
        <SalesEngineerDetails
          engineer={details.record}
          onClose={details.close}
          actions={
            <Button
              size="sm"
              icon={<PencilLineIcon />}
              disabledReason={canSet ? undefined : t('common.noPermission')}
              onClick={() => setEditing(details.record)}
            >
              {t('targets.edit')}
            </Button>
          }
        />
      )}

      <FormDialog
        schema={targetSchema}
        serverError={setTarget.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('targets.edit')}
        description={editing ? f.l(editing.name) : undefined}
        submitLabel={t('common.save')}
        busy={setTarget.isPending}
        initial={{ target: String(editing?.monthlyTarget ?? '') }}
        fields={[{ name: 'target', label: t('targets.col.target'), type: 'amount', required: true, full: true }]}
        onSubmit={(v) =>
          editing &&
          setTarget.mutate(
            { id: editing.id, target: v.target },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />
    </div>
  );
}

type EngineerRow = Employee & ReturnType<typeof stats>;

export function SalesEngineersPage() {
  const branchesOn = useFeature('multiBranch');
  const deals = useDealList();
  const quotations = useQuotationList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<EngineerRow>();
  const { data, isLoading, isError, refetch } = useSalesTeam();
  const rows = useMemo<EngineerRow[]>(
    () => (data ?? []).map((e) => ({ ...e, ...stats(e.id, deals, quotations) })),
    [data, deals, quotations]
  );
  const details = useOpenRecord(data ? rows : undefined, employeeId);

  const columns = useMemo<ColumnDef<EngineerRow>[]>(
    () => [
      k.employee('engineer', t('targets.col.engineer'), (r) => r.id),
      k.text('title', t('engineers.col.title'), (r) => f.l(r.title)),
      // GEN-02: the branch only while Settings › Features has several branches on.
      ...(branchesOn
        ? [
            k.label(
              'branch',
              t('targets.col.branch'),
              (r) => r.branch,
              (r) => f.l(branches.find((b) => b.id === r.branch)?.name ?? { en: '', ar: '' })
            )
          ]
        : []),
      k.text('phone', t('engineers.col.phone'), (r) => r.phone),
      k.number('open', t('engineers.col.open'), (r) => r.openDeals),
      k.money('pipeline', t('engineers.col.pipeline'), (r) => r.pipeline),
      k.number('quotes', t('engineers.col.quotes'), (r) => r.quotes),
      k.number('won', t('engineers.col.won'), (r) => r.won),
      k.percent('winRate', t('engineers.col.winRate'), (r) => r.winRate)
    ],

    [k, f, t, branchesOn]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader title={t('engineers.title')} description={t('engineers.subtitle')} />
      <DataTable<EngineerRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="sales-engineers"
        exportTitle={t('engineers.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('targets.search')}
        onRowClick={details.open}
        filters={
          branchesOn
            ? [
                {
                  columnId: 'branch',
                  label: t('targets.col.branch'),
                  options: branches.map((b) => ({ value: b.id, label: f.l(b.name) }))
                }
              ]
            : []
        }
        emptyState={<EmptyState icon={UsersIcon} title={t('engineers.emptyTitle')} />}
      />
      {details.record && <SalesEngineerDetails engineer={details.record} onClose={details.close} />}
    </div>
  );
}
