import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { HistoryIcon, PencilIcon, BanIcon, RefreshCwIcon, PlusIcon, ScrollTextIcon } from 'lucide-react';
import type { SystemId } from '../../../../types/domain';
import type { AmcTermStatus, AmcContract } from '../../../../types/backoffice';
import { ServiceProfitCard } from '../../components/ServiceProfitCard';
import { errorText } from '../../../../lib/api/errorText';
import {
  localToday,
  termStatusOf,
  remainingDays,
  monthsBetween,
  amcStatusOf,
  renewalStart,
  currentTerm
} from '../../amcTerms';
import { systems, systemById } from '../../../../config/systems';
import { usePermission } from '../../../../hooks/usePermission';
import { mayCall } from '../../../../lib/accessPolicy';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Badge } from '../../../../components/ui/Badge';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { Dialog } from '../../../../components/ui/Dialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { type FormField, FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { cn } from '../../../../lib/cn';
import { useAmc, useAmcReady } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useSettings, useClientById, useClientList, useProjectList } from '../../../../hooks/useLookups';
import {
  amcTermChoices,
  amcResponseChoices,
  amcCancelSchema,
  amcSchema,
  amcRenewSchema,
  amcEditSchema
} from '../../schemas';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseServiceLookupSearch } from '../../../../lib/drilldownSearch';
import { type FilterChip, FilterChips } from '../../../../components/ui/FilterChips';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { useRemainingText, byId, byCode, isNamed, useRelatedLinks } from './shared';

const amcStatusTone: Record<AmcTermStatus, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  active: 'success',
  expiring: 'warning',
  expired: 'danger',
  renewed: 'info',
  upcoming: 'neutral',
  cancelled: 'neutral'
};

function AmcStatusBadge({ status }: { status: AmcTermStatus }) {
  const { t } = useTranslation();
  return (
    <Badge tone={amcStatusTone[status]} dot>
      {t(`svc.amc.status.${status}`)}
    </Badge>
  );
}

/** Fields shared by the create and renew forms: term, custom end, coverage and value. */
function useAmcTermFields(): FormField[] {
  const { t } = useTranslation();
  const f = useFormat();
  return [
    {
      name: 'term',
      label: t('svc.amc.term'),
      type: 'select',
      required: true,
      hint: t('svc.amc.termHint'),
      options: amcTermChoices.map((v) => ({
        value: v,
        label: v === 'custom' ? t('svc.amc.customEnd') : t('svc.amc.months', { n: f.number(Number(v)) })
      }))
    },
    { name: 'end', label: t('svc.amc.endDate'), type: 'date', hint: t('svc.amc.endHint') },
    { name: 'visits', label: t('svc.amc.visits'), type: 'quantity', required: true },
    {
      name: 'response',
      label: t('svc.amc.response'),
      type: 'select',
      required: true,
      options: amcResponseChoices.map((v) => ({ value: v, label: t('svc.amc.hours', { n: f.number(Number(v)) }) }))
    },
    {
      name: 'parts',
      label: t('svc.amc.parts'),
      type: 'select',
      required: true,
      options: [
        { value: 'yes', label: t('svc.amc.partsIncluded') },
        { value: 'no', label: t('svc.amc.partsExcluded') }
      ]
    },
    { name: 'value', label: t('svc.amc.termValue'), type: 'amount', required: true }
  ];
}

/** Term choice from the form: calendar months, or the custom end date. */
const termOf = (v: { term: string; end: string }) =>
  v.term === 'custom' ? { endDate: v.end } : { termMonths: Number(v.term) };

function AmcHistoryDialog({ amc, onClose }: { amc: AmcContract | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <Dialog
      open={Boolean(amc)}
      onClose={onClose}
      size="lg"
      title={t('svc.amc.historyTitle', { code: amc?.code ?? '' })}
      description={t('svc.amc.historyHint')}
    >
      {amc?.cancellation && (
        <p className="mb-3 rounded-lg border border-line bg-surface-2 p-3 text-[13px]">
          {t('svc.amcCancel.cancelledOn', {
            date: f.date(amc.cancellation.effectiveDate),
            reason: amc.cancellation.reason
          })}
        </p>
      )}
      {amc && <AmcTermsTable amc={amc} />}
    </Dialog>
  );
}

/** Every term of a contract, newest first. */
function AmcTermsTable({ amc }: { amc: AmcContract }) {
  const { t } = useTranslation();
  const f = useFormat();
  const remaining = useRemainingText();
  const today = localToday();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-start text-[13px]">
        <thead className="text-xs text-fg-subtle">
          <tr>
            <th className="py-2 text-start font-medium">{t('svc.amc.termNo')}</th>
            <th className="py-2 text-start font-medium">{t('svc.amc.start')}</th>
            <th className="py-2 text-start font-medium">{t('svc.amc.endDate')}</th>
            <th className="py-2 text-start font-medium">{t('svc.amc.term')}</th>
            <th className="py-2 text-start font-medium">{t('svc.amc.coverageTerms')}</th>
            <th className="py-2 text-end font-medium">{t('svc.amc.termValue')}</th>
            <th className="py-2 text-start font-medium">{t('finance.inv.status')}</th>
          </tr>
        </thead>
        <tbody>
          {[...amc.terms].reverse().map((term) => {
            const status = termStatusOf(amc, term, today);
            return (
              <tr key={term.no} className="border-t border-line">
                <td className="py-2 font-mono">{f.number(term.no)}</td>
                <td className="py-2">{f.date(term.startDate)}</td>
                <td className="py-2">
                  {f.date(term.endDate)}
                  {status !== 'renewed' && (
                    <span className="block text-xs text-fg-subtle">
                      {remaining(remainingDays(term.endDate, today))}
                    </span>
                  )}
                </td>
                <td className="py-2">
                  {term.months
                    ? t('svc.amc.months', { n: f.number(term.months) })
                    : t('svc.amc.customMonths', { n: f.number(monthsBetween(term.startDate, term.endDate)) })}
                </td>
                <td className="py-2 text-xs text-fg-muted">
                  {t('svc.amc.coverageLine', {
                    visits: f.number(term.visitsPerYear),
                    hours: f.number(term.responseHours),
                    parts: t(term.partsIncluded ? 'svc.amc.partsIncluded' : 'svc.amc.partsExcluded')
                  })}
                </td>
                <td className="py-2 text-end font-medium">{f.money(term.value)}</td>
                <td className="py-2">
                  <AmcStatusBadge status={status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AmcPage() {
  /** Preventive visits a year offered on a new contract (Settings › Service & SLA). */
  const defaultVisits = useSettings().appSettings.amcVisitsPerYear;
  const clientById = useClientById();
  const allClients = useClientList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<AmcContract>();
  const { data, isLoading, isError, refetch } = useAmc();
  const ready = useAmcReady();
  const add = useCommand(serviceRepository.createAmc);
  const renew = useCommand(serviceRepository.renewAmc);
  const drill = useDrilldownSearch(parseServiceLookupSearch);
  const termFields = useAmcTermFields();
  const remaining = useRemainingText();
  const [adding, setAdding] = useState(false);
  const [renewing, setRenewing] = useState<AmcContract | null>(null);
  const [history, setHistory] = useState<AmcContract | null>(null);
  const [editing, setEditing] = useState<AmcContract | null>(null);
  const [cancelling, setCancelling] = useState<AmcContract | null>(null);
  const update = useCommand(serviceRepository.updateAmc, undefined, { editing: editing?.id });
  const cancelAmc = useCommand(serviceRepository.cancelAmc);
  const canCancel = mayCall(usePermission().role, 'service', 'cancelAmc', false);
  const today = localToday();
  const all = data ?? [];
  const q = drill.search.q;
  const rows = q ? all.filter((a) => a.code === q) : all;
  const statusOf = (a: AmcContract) => amcStatusOf(a, today);
  const daysOf = (a: AmcContract) => remainingDays(a.endDate, today);
  const canEdit = can('maintenance', 'edit');
  const chips: FilterChip[] = q ? [{ key: 'q', label: t('svc.amc.code'), value: q }] : [];
  // `?open=<id>` opens a contract's details; an older `?q=<code>` link also opens it and keeps its filter chip.
  const { record: viewing, open: openAmc, close: closeAmc } = useOpenRecord(data, byId, { keys: byCode });
  useOpenNamed(data, q, isNamed, openAmc);
  const related = useRelatedLinks();
  const projects = useProjectList();

  /** What the role may do with a contract: on its row and in its details. */
  const amcActions = (r: AmcContract) => (
    <div className="flex justify-end gap-1.5">
      <Button size="xs" variant="ghost" icon={<HistoryIcon />} onClick={() => setHistory(r)}>
        {t('svc.amc.history', { n: f.number(r.terms.length) })}
      </Button>
      {statusOf(r) !== 'expired' && statusOf(r) !== 'cancelled' && (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilIcon />}
          disabledReason={canEdit ? undefined : t('common.noPermission')}
          onClick={() => setEditing(r)}
        >
          {t('svc.amcEdit.action')}
        </Button>
      )}
      {(statusOf(r) === 'active' || statusOf(r) === 'expiring') && (
        <Button
          size="xs"
          variant="ghost"
          icon={<BanIcon />}
          disabledReason={canCancel ? undefined : t('common.noPermission')}
          onClick={() => setCancelling(r)}
        >
          {t('svc.amcCancel.action')}
        </Button>
      )}
      {statusOf(r) !== 'active' && statusOf(r) !== 'renewed' && statusOf(r) !== 'cancelled' && (
        <Button
          size="xs"
          icon={<RefreshCwIcon />}
          disabledReason={canEdit ? undefined : t('common.noPermission')}
          onClick={() => setRenewing(r)}
        >
          {t('svc.amc.renew')}
        </Button>
      )}
    </div>
  );

  const columns = useMemo<ColumnDef<AmcContract>[]>(
    () => [
      k.code(t('svc.amc.code'), (r) => r.code),
      k.client(t('svc.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.systems(t('svc.amc.coverage'), (r) => r.coverage),
      k.date('start', t('svc.amc.start'), (r) => r.startDate),
      k.date('end', t('svc.amc.endDate'), (r) => r.endDate),
      {
        id: 'remaining',
        header: t('svc.amc.remaining'),
        accessorFn: daysOf,
        meta: { label: t('svc.amc.remaining'), exportValue: (r: AmcContract) => remaining(daysOf(r)) },
        cell: ({ row }) => (
          <span className={cn('text-fg-muted', daysOf(row.original) <= 30 && 'font-medium text-fg')}>
            {remaining(daysOf(row.original))}
          </span>
        )
      },
      k.text('term', t('svc.amc.term'), (r) =>
        r.termMonths
          ? t('svc.amc.months', { n: f.number(r.termMonths) })
          : t('svc.amc.customMonths', { n: f.number(monthsBetween(r.startDate, r.endDate)) })
      ),
      k.number('visits', t('svc.amc.visits'), (r) => r.visitsPerYear),
      k.text('response', t('svc.amc.response'), (r) => t('svc.amc.hours', { n: f.number(r.responseHours) })),
      k.text('parts', t('svc.amc.parts'), (r) =>
        t(r.partsIncluded ? 'svc.amc.partsIncluded' : 'svc.amc.partsExcluded')
      ),
      k.money('value', t('svc.amc.termValue'), (r) => r.value),
      {
        id: 'state',
        header: t('finance.inv.status'),
        accessorFn: statusOf,
        filterFn: 'equalsString',
        meta: { label: t('finance.inv.status'), exportValue: (r: AmcContract) => t(`svc.amc.status.${statusOf(r)}`) },
        cell: ({ row }) => <AmcStatusBadge status={statusOf(row.original)} />
      },
      k.actions(amcActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, canEdit, canCancel, today]
  );

  const renewStart = renewing ? renewalStart(renewing.endDate, today) : '';

  return (
    <div className={page}>
      <PageHeader
        title={t('svc.amc.title')}
        description={t('svc.amc.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={
              !can('maintenance', 'create')
                ? t('common.noPermission')
                : (ready.data ?? []).length === 0
                  ? t('svc.amc.noneReady')
                  : undefined
            }
          >
            {t('svc.amc.new')}
          </Button>
        }
      />

      <FilterChips chips={chips} onRemove={() => drill.remove('q')} onClear={drill.clear} />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('svc.amc.active'),
            value: f.number(all.filter((a) => statusOf(a) === 'active' || statusOf(a) === 'renewed').length)
          },
          { label: t('svc.amc.renewal'), value: f.number(all.filter((a) => statusOf(a) === 'expiring').length) },
          { label: t('svc.amc.status.expired'), value: f.number(all.filter((a) => statusOf(a) === 'expired').length) },
          { label: t('svc.amc.ready'), value: f.number((ready.data ?? []).length) }
        ]}
      />

      <DataTable<AmcContract>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="amcContracts"
        exportName="amc-contracts"
        exportTitle={t('svc.amc.title')}
        canExport={can('maintenance', 'export')}
        searchPlaceholder={t('svc.amc.search')}
        initialSorting={[{ id: 'remaining', desc: false }]}
        onRowClick={openAmc}
        filters={[
          {
            columnId: 'state',
            label: t('finance.inv.status'),
            options: (['active', 'expiring', 'expired', 'renewed', 'cancelled'] as const).map((v) => ({
              value: v,
              label: t(`svc.amc.status.${v}`)
            }))
          }
        ]}
        emptyState={
          <EmptyState icon={ScrollTextIcon} title={t('svc.amc.emptyTitle')} description={t('svc.amc.emptyBody')} />
        }
      />

      <ServiceProfitCard />

      <FormDialog
        key={cancelling?.id ?? 'cancelling-none'}
        schema={amcCancelSchema}
        serverError={cancelAmc.error}
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('svc.amcCancel.title', { code: cancelling?.code ?? '' })}
        description={t('svc.amcCancel.hint')}
        submitLabel={t('svc.amcCancel.action')}
        submitTone="danger"
        busy={cancelAmc.isPending}
        initial={{ effectiveDate: today }}
        fields={[
          { name: 'effectiveDate', label: t('svc.amcCancel.effectiveDate'), type: 'date', required: true },
          { name: 'reason', label: t('svc.amcCancel.reasonLabel'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) =>
          cancelling &&
          cancelAmc.mutate(
            { id: cancelling.id, reason: v.reason, effectiveDate: v.effectiveDate.slice(0, 10) },
            {
              onSuccess: () => {
                toast.success(t('svc.amcCancel.done'));
                setCancelling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        schema={amcSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('svc.amc.new')}
        description={t('svc.amc.formHint')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        initial={{
          source: 'project',
          term: '12',
          visits: String(defaultVisits),
          response: '24',
          parts: 'no',
          start: today
        }}
        fields={[
          {
            name: 'source',
            label: t('svc.amc.source'),
            type: 'select',
            required: true,
            full: true,
            options: [
              { value: 'project', label: t('svc.amc.sourceProject') },
              { value: 'external', label: t('svc.amc.sourceExternal') }
            ]
          },
          {
            name: 'projectId',
            label: t('svc.amc.project'),
            type: 'select',
            required: true,
            full: true,
            showWhen: (v) => v.source !== 'external',
            options: (ready.data ?? []).map((p) => ({
              value: p.id,
              label: `${p.code} · ${f.l(clientById(p.clientId)?.name)}`
            }))
          },
          // A system another company installed: the client, where it is, what is covered and who installed it.
          {
            name: 'clientId',
            label: t('svc.col.client'),
            type: 'select',
            required: true,
            full: true,
            showWhen: (v) => v.source === 'external',
            options: allClients.map((c) => ({ value: c.id, label: `${c.code} · ${f.l(c.name)}` }))
          },
          {
            name: 'siteAddress',
            label: t('svc.amc.site'),
            required: true,
            full: true,
            showWhen: (v) => v.source === 'external'
          },
          {
            name: 'coverage',
            label: t('svc.amc.coverage'),
            type: 'multiselect',
            required: true,
            full: true,
            showWhen: (v) => v.source === 'external',
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          {
            name: 'installedBy',
            label: t('svc.amc.installedBy'),
            full: true,
            placeholder: t('svc.amc.installedByPh'),
            showWhen: (v) => v.source === 'external'
          },
          { name: 'start', label: t('svc.amc.start'), type: 'date', required: true },
          ...termFields
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              ...(v.source === 'external'
                ? {
                    clientId: v.clientId,
                    siteAddress: v.siteAddress,
                    coverage: v.coverage as SystemId[],
                    installedBy: v.installedBy || undefined
                  }
                : { projectId: v.projectId }),
              startDate: v.start,
              ...termOf(v),
              visitsPerYear: v.visits,
              responseHours: Number(v.response),
              partsIncluded: v.parts === 'yes',
              value: v.value
            },
            {
              onSuccess: (a) => {
                toast.success(t('svc.amc.created', { code: a.code }), {
                  description: t('svc.amc.createdBody', { start: f.date(a.startDate), end: f.date(a.endDate) })
                });
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        schema={amcRenewSchema}
        serverError={renew.error}
        open={Boolean(renewing)}
        onClose={() => setRenewing(null)}
        title={t('svc.amc.renewTitle', { code: renewing?.code ?? '' })}
        description={
          renewing
            ? t(renewStart === today && renewing.endDate < today ? 'svc.amc.renewLapsed' : 'svc.amc.renewHint', {
                start: f.date(renewStart),
                end: f.date(renewing.endDate)
              })
            : undefined
        }
        submitLabel={t('svc.amc.renew')}
        busy={renew.isPending}
        initial={
          renewing
            ? {
                term:
                  renewing.termMonths && amcTermChoices.includes(String(renewing.termMonths) as never)
                    ? String(renewing.termMonths)
                    : '12',
                visits: String(renewing.visitsPerYear),
                response: amcResponseChoices.includes(String(renewing.responseHours) as never)
                  ? String(renewing.responseHours)
                  : '24',
                parts: renewing.partsIncluded ? 'yes' : 'no',
                value: String(renewing.value)
              }
            : undefined
        }
        fields={termFields}
        onSubmit={(v) => {
          if (!renewing) return;
          renew.mutate(
            {
              id: renewing.id,
              ...termOf(v),
              visitsPerYear: v.visits,
              responseHours: Number(v.response),
              partsIncluded: v.parts === 'yes',
              value: v.value
            },
            {
              onSuccess: (a) => {
                toast.success(t('svc.amc.renewed', { code: a.code, end: f.date(a.endDate) }));
                setRenewing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      />

      <FormDialog
        key={editing?.id ?? 'editing-none'}
        schema={amcEditSchema(editing ? currentTerm(editing).startDate : '')}
        serverError={update.error}
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('svc.amcEdit.title', { code: editing?.code ?? '' })}
        description={editing ? t('svc.amcEdit.hint', { start: f.date(currentTerm(editing).startDate) }) : undefined}
        submitLabel={t('common.save')}
        busy={update.isPending}
        initial={
          editing
            ? {
                end: currentTerm(editing).endDate,
                visits: String(currentTerm(editing).visitsPerYear),
                response: String(currentTerm(editing).responseHours),
                parts: currentTerm(editing).partsIncluded ? 'yes' : 'no',
                value: String(currentTerm(editing).value)
              }
            : undefined
        }
        fields={[
          { name: 'end', label: t('svc.amc.endDate'), type: 'date', required: true },
          ...termFields.filter((fd) => fd.name !== 'term' && fd.name !== 'end')
        ]}
        onSubmit={(v) => {
          if (!editing) return;
          update.mutate(
            {
              id: editing.id,
              endDate: v.end,
              visitsPerYear: v.visits,
              responseHours: Number(v.response),
              partsIncluded: v.parts === 'yes',
              value: v.value
            },
            {
              onSuccess: (a) => {
                toast.success(t('svc.amcEdit.saved', { code: a.code }));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      />

      <AmcHistoryDialog amc={history} onClose={() => setHistory(null)} />
      <RecordDetails
        open={viewing !== null && !history && !editing && !renewing && !cancelling}
        onClose={closeAmc}
        size="xl"
        title={viewing ? `${viewing.code} · ${f.l(clientById(viewing.clientId)?.name)}` : ''}
        subtitle={viewing ? <AmcStatusBadge status={statusOf(viewing)} /> : undefined}
        fields={
          viewing
            ? [
                { label: t('svc.col.client'), value: f.l(clientById(viewing.clientId)?.name) },
                ...(viewing.projectId
                  ? [
                      {
                        label: t('svc.amc.project'),
                        value: projects.find((p) => p.id === viewing.projectId)?.code ?? viewing.projectId
                      }
                    ]
                  : [
                      // A system another company installed: where it is and who installed it.
                      { label: t('svc.amc.site'), value: viewing.site?.address ?? '—' },
                      { label: t('svc.amc.installedBy'), value: viewing.installedBy || t('svc.amc.otherCompany') }
                    ]),
                {
                  label: t('svc.amc.coverage'),
                  value: viewing.coverage.map((s) => f.l(systemById[s].label)).join(' · '),
                  full: true
                },
                { label: t('svc.amc.start'), value: f.date(viewing.startDate) },
                { label: t('svc.amc.endDate'), value: f.date(viewing.endDate) },
                { label: t('svc.amc.remaining'), value: remaining(daysOf(viewing)) },
                {
                  label: t('svc.amc.term'),
                  value: viewing.termMonths
                    ? t('svc.amc.months', { n: f.number(viewing.termMonths) })
                    : t('svc.amc.customMonths', { n: f.number(monthsBetween(viewing.startDate, viewing.endDate)) })
                },
                { label: t('svc.amc.visits'), value: f.number(viewing.visitsPerYear) },
                { label: t('svc.amc.response'), value: t('svc.amc.hours', { n: f.number(viewing.responseHours) }) },
                {
                  label: t('svc.amc.parts'),
                  value: t(viewing.partsIncluded ? 'svc.amc.partsIncluded' : 'svc.amc.partsExcluded')
                },
                { label: t('svc.amc.termValue'), value: f.money(viewing.value) },
                ...(viewing.cancellation
                  ? [
                      {
                        label: t('svc.amcCancel.action'),
                        value: t('svc.amcCancel.cancelledOn', {
                          date: f.date(viewing.cancellation.effectiveDate),
                          reason: viewing.cancellation.reason
                        }),
                        full: true
                      }
                    ]
                  : [])
              ]
            : []
        }
        links={
          viewing
            ? related([
                {
                  label: `${t('svc.col.client')}: ${f.l(clientById(viewing.clientId)?.name)}`,
                  to: `/clients/${encodeURIComponent(viewing.clientId)}`
                },
                // An AMC on a system another company installed has no project to open.
                ...(viewing.projectId
                  ? [
                      {
                        label: `${t('svc.amc.project')}: ${projects.find((p) => p.id === viewing.projectId)?.code ?? ''}`,
                        to: `/projects/${encodeURIComponent(viewing.projectId)}`
                      }
                    ]
                  : []),
                { label: t('svc.visit.title'), to: '/service/preventive' }
              ])
            : undefined
        }
        actions={viewing ? amcActions(viewing) : undefined}
      >
        {viewing && (
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">
              {t('svc.amc.historyTitle', { code: viewing.code })}
            </h3>
            <AmcTermsTable amc={viewing} />
          </section>
        )}
      </RecordDetails>
    </div>
  );
}
