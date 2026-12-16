import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  BanIcon,
  CalendarClockIcon,
  ThermometerIcon,
  HistoryIcon,
  PencilLineIcon,
  UserCheckIcon,
  SearchXIcon,
  UserPlusIcon,
  UsersRoundIcon
} from 'lucide-react';
import type { Lead, LeadGrade } from '../../../types/records';

import { cityById } from '../../../config/cities';

import { useListOptions } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { DataTable } from '../../../components/ui/DataTable';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { systemById } from '../../../config/systems';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { salesRepository } from '../../../features/sales/repository';
import { errorText } from '../../../lib/api/errorText';
import {
  useCampaignById,
  useCampaignList,
  useClientById,
  useEmployeeById,
  useSalesEngineerList,
  useSettings
} from '../../../hooks/useLookups';
import { ClientDetailsDialog } from '../../clients/components/ClientDetailsDialog';
import { assignOwnerSchema, disqualifySchema, leadFollowUpSchema, rateLeadSchema } from '../schemas';
import { leadResponse } from '../leadScore';
import { defaultLeadScoring } from '../../../config/settingsDefaults';
import { daysOverdue, isLeadFollowUpOverdue, isOpenLead } from '../followUpAging';

interface LeadsTableProps {
  rows: Lead[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  exportName: string;
  exportTitle: string;
  emptyAction?: ReactNode;
  /** Every lead the page loaded (undefined while loading), so `?open=<id>` finds a lead the filters hide. */
  allRows?: Lead[];
  /** A drill-down code (`?code=`) that names one lead: its details open too. */
  drillCode?: string;
  /** Clears the page's drill-down filters; offered when they leave no lead out of the ones in scope. */
  onClearFilters?: () => void;
}

const gradeTone = { hot: 'danger', warm: 'warning', cold: 'info', unqualified: 'neutral', invalid: 'neutral' } as const;
const grades: LeadGrade[] = ['hot', 'warm', 'cold', 'unqualified', 'invalid'];
const leadId = (l: Lead) => l.id;
const leadKeys = (l: Lead) => [l.code];

/** Shared by Leads (Sales) and Lead Generation (Marketing), the direct link between the two teams. */
export function LeadsTable({
  rows,
  isLoading,
  isError,
  onRetry,
  exportName,
  exportTitle,
  emptyAction,
  allRows,
  drillCode,
  onClearFilters
}: LeadsTableProps) {
  const campaignById = useCampaignById();
  const campaigns = useCampaignList();
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const lossReasonOptions = useListOptions('lossReasons');
  const navigate = useNavigate();
  const { can, canNav, role } = usePermission();
  const employeeById = useEmployeeById();
  const k = useColumnKit<Lead>();
  const [assigning, setAssigning] = useState<Lead[] | null>(null);
  const [disqualifying, setDisqualifying] = useState<Lead[] | null>(null);
  const assign = useCommand(salesRepository.assignLeads);
  const convert = useCommand(salesRepository.convertLeads, (ids: string[]) => ({ ids }));
  const disqualify = useCommand(salesRepository.disqualifyLeads);
  const setFollowUp = useCommand(salesRepository.setLeadFollowUp);
  const rate = useCommand(salesRepository.rateLead);
  const [rating, setRating] = useState<Lead | null>(null);
  const scoring = useSettings().leadScoring ?? defaultLeadScoring;
  const [planning, setPlanning] = useState<Lead | null>(null);
  const [history, setHistory] = useState<Lead | null>(null);
  const [editingClient, setEditingClient] = useState<string | null>(null);
  const clientById = useClientById();
  const recordLinks = useRecordLinks();
  const details = useOpenRecord(allRows ?? (isLoading ? undefined : rows), leadId, {
    keys: leadKeys,
    drill: drillCode
  });

  // Only the Sales Manager assigns or reassigns leads; the engine enforces the same rule.
  const canAssign = role === 'salesManager';
  const assignReason = canAssign ? undefined : t('leads.assignManagerOnly');
  const canConvert = can('sales', 'edit');
  const noAccess = t('common.noPermission');

  const runConvert = (leads: Lead[], clear?: () => void) => {
    const open = leads.filter((l) => l.status === 'new' || l.status === 'assigned');
    if (open.length === 0) return;
    convert.mutateAsync(open.map((l) => l.id)).then(
      (done) => {
        const first = done[0];
        toast.success(t('leads.convertedToast', { client: f.l(first.client.name), code: first.survey.code }), {
          description: t('leads.convertedBody'),
          action: canNav('site-surveys')
            ? { label: t('leads.openSurveys'), onClick: () => navigate({ to: '/presales/surveys' }) }
            : undefined
        });
        clear?.();
      },
      () => toast.error(t('common.errorTitle'))
    );
  };
  const isConverting = (id: string) => convert.pendingInputs.some((ids) => ids.includes(id));

  const historyList = (lead: Lead) =>
    (lead.assignmentHistory ?? []).length > 0 ? (
      <ol className="space-y-2 text-[13px]">
        {(lead.assignmentHistory ?? []).map((h) => (
          <li key={`${h.at}-${h.to}`} className="rounded-lg border border-line px-3 py-2">
            <p>
              {h.from
                ? t('leads.historyMoved', {
                    from: f.l(employeeById(h.from)?.name),
                    to: f.l(employeeById(h.to)?.name)
                  })
                : t('leads.historyAssigned', { to: f.l(employeeById(h.to)?.name) })}
            </p>
            <p className="text-xs text-fg-subtle">
              {t('leads.historyBy', { by: f.l(employeeById(h.by)?.name), date: f.date(h.at) })}
            </p>
          </li>
        ))}
      </ol>
    ) : (
      <p className="text-[13px] text-fg-muted">{t('leads.historyEmpty')}</p>
    );

  const rowActions = (r: Lead) => (
    <>
      {r.status !== 'disqualified' && (
        <Button
          size="xs"
          variant="ghost"
          icon={<ThermometerIcon />}
          aria-label={t('leads.grade.action')}
          disabledReason={canConvert ? undefined : noAccess}
          onClick={() => setRating(r)}
        />
      )}
      {r.status !== 'disqualified' && (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          aria-label={t('crmForms.client.edit')}
          disabledReason={canConvert ? undefined : noAccess}
          onClick={() => setEditingClient(r.clientId)}
        />
      )}
      {r.status === 'new' ? (
        <Button size="xs" icon={<UsersRoundIcon />} disabledReason={assignReason} onClick={() => setAssigning([r])}>
          {t('leads.assign')}
        </Button>
      ) : r.status === 'assigned' ? (
        <>
          <Button
            size="xs"
            variant="ghost"
            icon={<CalendarClockIcon />}
            aria-label={t('leads.setFollowUp')}
            disabledReason={canConvert ? undefined : noAccess}
            onClick={() => setPlanning(r)}
          />
          <Button
            size="xs"
            variant="ghost"
            icon={<HistoryIcon />}
            aria-label={t('leads.history')}
            onClick={() => setHistory(r)}
          />
          <Button
            size="xs"
            variant="primary"
            icon={<UserCheckIcon />}
            loading={isConverting(r.id)}
            disabledReason={canConvert ? undefined : noAccess}
            onClick={() => runConvert([r])}
          >
            {t('leads.convert')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            icon={<BanIcon />}
            disabledReason={canConvert ? undefined : noAccess}
            onClick={() => setDisqualifying([r])}
          >
            {t('leads.disqualify')}
          </Button>
        </>
      ) : (
        <Button
          size="xs"
          variant="ghost"
          icon={<HistoryIcon />}
          aria-label={t('leads.history')}
          onClick={() => setHistory(r)}
        />
      )}
    </>
  );

  const gradeBadges = (r: Lead) => {
    const response = leadResponse(r, scoring);
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        <Badge tone={gradeTone[r.grade ?? 'cold']} dot>
          {t(`leads.grade.is.${r.grade ?? 'cold'}`)}
        </Badge>
        {isOpenLead(r) && !r.contactedAt && response.late && <Badge tone="danger">{t('leads.grade.noContact')}</Badge>}
      </span>
    );
  };

  const columns = useMemo<ColumnDef<Lead>[]>(
    () => [
      k.code(t('leads.col.code'), (r) => r.code),
      k.text('name', t('leads.col.name'), (r) => f.l(r.name), true),
      k.text('contact', t('leads.col.contact'), (r) => f.l(r.contact)),
      k.phone('phone', t('common.phone'), (r) => r.phone),
      k.label(
        'campaign',
        t('leads.col.source'),
        (r) => r.campaignId,
        (r) => f.l(campaignById(r.campaignId)?.name)
      ),
      k.label(
        'city',
        t('leads.col.city'),
        (r) => r.cityId,
        (r) => f.l(cityById[r.cityId].name)
      ),
      k.systems(t('leads.col.systems'), (r) => r.systems),
      k.money('value', t('leads.col.value'), (r) => r.value),
      k.number('score', t('leads.col.score'), (r) => r.score),
      {
        id: 'grade',
        accessorFn: (r) => r.grade ?? 'cold',
        filterFn: 'equalsString',
        header: t('leads.grade.title'),
        meta: {
          label: t('leads.grade.title'),
          exportValue: (r: Lead) => t(`leads.grade.is.${r.grade ?? 'cold'}`)
        },
        cell: ({ row }) => gradeBadges(row.original)
      },
      k.employee('owner', t('leads.col.owner'), (r) => r.ownerId),
      k.status('status', t('leads.col.status'), (r) => r.status),
      k.label(
        'clientType',
        t('leads.col.type'),
        (r) => r.clientType ?? 'individual',
        (r) => t(`lead.clientTypes.${r.clientType ?? 'individual'}`)
      ),
      {
        id: 'followUp',
        accessorFn: (r) => (r.nextFollowUp ? new Date(r.nextFollowUp).getTime() : 0),
        header: t('leads.col.followUp'),
        meta: {
          label: t('leads.col.followUp'),
          exportValue: (r: Lead) => r.nextFollowUp?.slice(0, 10) ?? ''
        },
        cell: ({ row }) => {
          const lead = row.original;
          if (!lead.nextFollowUp || !isOpenLead(lead)) return <span className="text-fg-subtle">—</span>;
          return (
            <span className="flex items-center gap-1.5 text-fg-muted">
              {f.date(lead.nextFollowUp)}
              {isLeadFollowUpOverdue(lead) && (
                <Badge tone="danger" dot>
                  {t('leads.overdueDays', { n: f.number(daysOverdue(lead.nextFollowUp)) })}
                </Badge>
              )}
            </span>
          );
        }
      },
      k.date('created', t('leads.col.created'), (r) => r.createdAt),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canAssign, canConvert, convert.pendingInputs, campaignById, scoring]
  );

  return (
    <>
      <DataTable<Lead>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        pinned={['code']}
        importEntity="leads"
        exportName={exportName}
        exportTitle={exportTitle}
        canExport={can('sales', 'export') || can('marketing', 'export')}
        searchPlaceholder={t('leads.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('leads.col.status'),
            options: (['new', 'assigned', 'converted', 'disqualified'] as const).map((s) => ({
              value: s,
              label: t(`status.${s}`)
            }))
          },
          {
            columnId: 'grade',
            label: t('leads.grade.title'),
            options: grades.map((g) => ({ value: g, label: t(`leads.grade.is.${g}`) }))
          },
          {
            columnId: 'campaign',
            label: t('leads.col.source'),
            options: campaigns.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          {
            columnId: 'owner',
            label: t('leads.col.owner'),
            options: salesEngineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <>
            <Button
              size="xs"
              icon={<UsersRoundIcon />}
              disabledReason={assignReason}
              onClick={() => setAssigning(selected.filter((l) => l.status === 'new' || l.status === 'assigned'))}
            >
              {t('leads.assign')}
            </Button>
            <Button
              size="xs"
              icon={<UserCheckIcon />}
              disabledReason={canConvert ? undefined : noAccess}
              onClick={() => runConvert(selected, clear)}
            >
              {t('leads.convert')}
            </Button>
          </>
        )}
        emptyState={
          onClearFilters && rows.length === 0 && (allRows?.length ?? 0) > 0 ? (
            // There are leads; the page's filter (status, owner…) matches none of them.
            <EmptyState
              icon={SearchXIcon}
              title={t('table.noResults')}
              description={t('table.noResultsBody')}
              action={
                <Button size="sm" onClick={onClearFilters}>
                  {t('table.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={UserPlusIcon}
              title={t('leads.emptyTitle')}
              description={t('leads.emptyBody')}
              action={emptyAction}
            />
          )
        }
      />

      <FormDialog
        schema={assignOwnerSchema}
        serverError={assign.error}
        open={assigning !== null}
        onClose={() => setAssigning(null)}
        title={t('leads.assignTitle')}
        description={t('leads.assignBody')}
        submitLabel={t('leads.assign')}
        busy={assign.isPending}
        fields={[
          {
            name: 'ownerId',
            label: t('leads.col.owner'),
            type: 'select',
            required: true,
            full: true,
            options: salesEngineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        onSubmit={({ ownerId }) =>
          assign.mutate(
            { ids: (assigning ?? []).map((l) => l.id), ownerId },
            {
              onSuccess: () => {
                toast.success(t('leads.assignedToast', { name: f.l(employeeById(ownerId)?.name) }));
                setAssigning(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={`rate-${rating?.id ?? 'none'}`}
        schema={rateLeadSchema}
        serverError={rate.error}
        open={rating !== null}
        onClose={() => setRating(null)}
        title={t('leads.grade.action')}
        description={rating ? `${rating.code} · ${f.l(rating.name)}` : undefined}
        submitLabel={t('common.save')}
        busy={rate.isPending}
        initial={{ grade: rating?.gradeSet ? (rating.grade ?? 'auto') : 'auto' }}
        fields={[
          {
            name: 'grade',
            label: t('leads.grade.title'),
            type: 'select',
            required: true,
            full: true,
            options: (['auto', 'hot', 'warm', 'cold'] as const).map((g) => ({
              value: g,
              label:
                g === 'auto' ? t('leads.grade.auto', { n: f.number(rating?.score ?? 0) }) : t(`leads.grade.is.${g}`)
            }))
          },
          {
            name: 'reason',
            label: t('leads.grade.reason'),
            type: 'textarea',
            full: true,
            showWhen: (v) => v.grade !== 'auto',
            required: true
          }
        ]}
        onSubmit={({ grade, reason }) =>
          rating &&
          rate.mutate(
            { id: rating.id, grade: grade === 'auto' ? null : grade, reason },
            {
              onSuccess: () => {
                toast.success(t('leads.grade.saved'));
                setRating(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={planning?.id ?? 'none'}
        schema={leadFollowUpSchema}
        serverError={setFollowUp.error}
        open={planning !== null}
        onClose={() => setPlanning(null)}
        title={t('leads.setFollowUp')}
        description={planning ? `${planning.code} · ${f.l(planning.name)}` : undefined}
        submitLabel={t('common.save')}
        busy={setFollowUp.isPending}
        initial={{ date: planning?.nextFollowUp?.slice(0, 10) ?? '' }}
        fields={[{ name: 'date', label: t('lead.nextFollowUp'), type: 'date', required: true, full: true }]}
        onSubmit={({ date }) =>
          planning &&
          setFollowUp.mutate(
            { id: planning.id, date: new Date(date).toISOString() },
            {
              onSuccess: () => {
                toast.success(t('leads.followUpSavedToast'));
                setPlanning(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <Dialog
        open={history !== null}
        onClose={() => setHistory(null)}
        title={t('leads.historyTitle')}
        description={history ? `${history.code} · ${f.l(history.name)}` : undefined}
      >
        {history && historyList(history)}
      </Dialog>

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.name)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('leads.col.contact'), value: f.l(details.record.contact) },
            ...(details.record.jobTitle ? [{ label: t('lead.jobTitle'), value: details.record.jobTitle }] : []),
            { label: t('lead.phone'), value: <span dir="ltr">{details.record.phone}</span> },
            { label: t('lead.email'), value: details.record.email },
            { label: t('leads.col.city'), value: f.l(cityById[details.record.cityId]?.name) },
            { label: t('leads.col.source'), value: f.l(campaignById(details.record.campaignId)?.name) },
            {
              label: t('leads.col.type'),
              value: t(`lead.clientTypes.${details.record.clientType ?? 'individual'}`)
            },
            {
              label: t('leads.col.systems'),
              value: details.record.systems.map((s) => f.l(systemById[s].label)).join(', ')
            },
            { label: t('leads.col.value'), value: f.money(details.record.value) },
            { label: t('leads.col.score'), value: f.number(details.record.score) },
            {
              label: t('leads.grade.title'),
              value: (
                <>
                  {gradeBadges(details.record)}
                  {details.record.gradeSet && (
                    <span className="block text-xs text-fg-subtle">
                      {details.record.gradeSet.reason} · {f.l(employeeById(details.record.gradeSet.by)?.name)}
                    </span>
                  )}
                </>
              )
            },
            ...(details.record.contactedAt
              ? [
                  {
                    label: t('leads.grade.response'),
                    value: t('leads.grade.responseHours', {
                      n: f.number(Math.round(leadResponse(details.record, scoring).hours))
                    })
                  }
                ]
              : []),
            { label: t('leads.col.owner'), value: f.l(employeeById(details.record.ownerId)?.name) },
            {
              label: t('lead.nextFollowUp'),
              value: details.record.nextFollowUp ? f.date(details.record.nextFollowUp) : undefined
            },
            { label: t('leads.col.created'), value: f.date(details.record.createdAt) },
            ...(details.record.address ? [{ label: t('lead.companyAddress'), value: details.record.address }] : []),
            ...(details.record.source ? [{ label: t('lead.more.heardFrom'), value: details.record.source }] : []),
            ...(details.record.referredBy
              ? [
                  {
                    label: t('lead.more.referredBy'),
                    value: [
                      details.record.referredBy,
                      details.record.referralPercent === undefined ? '' : f.percent(details.record.referralPercent)
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }
                ]
              : []),
            ...(details.record.utm
              ? [{ label: t('lead.more.link'), value: Object.values(details.record.utm).filter(Boolean).join(' / ') }]
              : []),
            ...(details.record.notes ? [{ label: t('lead.notes'), value: details.record.notes }] : [])
          ]}
          links={recordLinks([
            { nav: 'clients', label: t('recSales.client'), to: `/clients/${details.record.clientId}` },
            {
              nav: 'pipeline',
              label: t('recSales.deal'),
              to: details.record.dealId && `/sales/pipeline?open=${details.record.dealId}`
            },
            {
              nav: 'campaigns',
              label: t('recSales.campaign'),
              to: details.record.campaignId && `/marketing/campaigns?open=${details.record.campaignId}`
            }
          ])}
          actions={<div className="flex flex-wrap items-center gap-1.5">{rowActions(details.record)}</div>}
        >
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('leads.historyTitle')}</h3>
            {historyList(details.record)}
          </section>
        </RecordDetails>
      )}

      <FormDialog
        schema={disqualifySchema}
        serverError={disqualify.error}
        open={disqualifying !== null}
        onClose={() => setDisqualifying(null)}
        title={t('leads.disqualifyTitle')}
        submitLabel={t('leads.disqualify')}
        busy={disqualify.isPending}
        fields={[
          {
            name: 'reason',
            label: t('pipeline.lostReason'),
            type: 'select',
            required: true,
            full: true,
            options: lossReasonOptions
          },
          {
            name: 'kind',
            label: t('leads.grade.kind'),
            type: 'select',
            required: true,
            full: true,
            options: (['unqualified', 'invalid'] as const).map((g) => ({
              value: g,
              label: t(`leads.grade.kinds.${g}`)
            }))
          }
        ]}
        initial={{ kind: 'unqualified' }}
        onSubmit={({ reason, kind }) =>
          disqualify.mutate(
            { ids: (disqualifying ?? []).map((l) => l.id), reason, invalid: kind === 'invalid' },
            {
              onSuccess: () => {
                toast.success(t('leads.disqualifiedToast'));
                setDisqualifying(null);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />

      <ClientDetailsDialog
        client={(editingClient && clientById(editingClient)) || null}
        onClose={() => setEditingClient(null)}
      />
    </>
  );
}
