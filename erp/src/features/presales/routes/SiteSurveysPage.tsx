import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { CalendarPlusIcon, ClipboardCheckIcon, MapPinIcon, PaperclipIcon, PlusIcon, XIcon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { SiteSurvey } from '../../../types/records';
import { cityById } from '../../../config/cities';

import { systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useBoqs, useLeads, useSurveys } from '../../handoff/api';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { SurveyDetails } from '../components/SurveyDetails';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { errorText } from '../../../lib/api/errorText';
import { useClientById, useDealList, useEmployeeById } from '../../../hooks/useLookups';
import { useCommand } from '../../../lib/api/useCommand';
import { presalesRepository } from '../../../features/presales/repository';
import { useDepartmentStaff } from '../../../hooks/useLookups';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { parseSurveysSearch } from '../../../lib/drilldownSearch';
import { surveyRequestSchema, surveyResultSchema, surveyScheduleSchema } from '../schemas';
import { reasonSchema } from '../../sales/schemas';
import { SurveyAttachmentsDialog } from '../components/SurveyAttachmentsDialog';

const surveyId = (s: SiteSurvey) => s.id;
const surveyKeys = (s: SiteSurvey) => [s.code];

export function SiteSurveysPage() {
  const engineers = useDepartmentStaff('presales');
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, ownDataOnly, user } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<SiteSurvey>();
  const { data, isLoading, isError, refetch } = useSurveys();
  // A report link opens the list narrowed to one survey; the table's clear button lifts it.
  const { search } = useDrilldownSearch(parseSurveysSearch);
  const [scheduling, setScheduling] = useState<SiteSurvey | null>(null);
  const [completing, setCompleting] = useState<SiteSurvey | null>(null);
  const [filesOf, setFilesOf] = useState<string | null>(null);
  const schedule = useCommand(presalesRepository.scheduleSurvey);
  const cancelVisit = useCommand(presalesRepository.cancelSurveyVisit);
  const [cancelling, setCancelling] = useState<SiteSurvey | null>(null);
  const complete = useCommand(presalesRepository.completeSurvey);
  const request = useCommand(presalesRepository.requestSurvey);
  const [requesting, setRequesting] = useState(false);
  // Quick New → Site survey opens the form here.
  usePendingForm('survey', () => setRequesting(true));
  const rows = useMemo(() => (data ?? []).filter(inScope), [data, inScope]);
  const details = useOpenRecord(data ? rows : undefined, surveyId, { keys: surveyKeys, drill: search.survey });
  const recordLinks = useRecordLinks();
  const employeeById = useEmployeeById();
  const boqs = useBoqs().data;
  const canEdit = can('presales', 'edit');
  const noAccess = t('common.noPermission');
  const deals = useDealList();
  const leads = useLeads().data;
  const clientById = useClientById();
  // Open deals whose survey is still to do: a survey Sales requested, or (for those who may convert) a lead.
  const dealOptions = useMemo(() => {
    const canConvert = can('sales', 'edit');
    const surveyOf = new Map((data ?? []).map((s) => [s.dealId, s]));
    const label = (d: (typeof deals)[number]) => `${d.code} · ${f.l(clientById(d.clientId)?.name)}`;
    return deals
      .filter((d) => !['lost', 'won', 'handover'].includes(d.stage) && inScope(d))
      .flatMap((d) => {
        const survey = surveyOf.get(d.id);
        if (survey) {
          return survey.status === 'completed'
            ? []
            : [
                {
                  value: d.id,
                  label: t('crmForms.survey.optOpen', { label: label(d), status: t(`status.${survey.status}`) })
                }
              ];
        }
        const lead = (leads ?? []).find((l) => l.dealId === d.id && (l.status === 'new' || l.status === 'assigned'));
        if (!lead) return [];
        return [
          {
            value: d.id,
            label: t(canConvert ? 'crmForms.survey.optLead' : 'crmForms.survey.optLeadBlocked', { label: label(d) }),
            disabled: !canConvert
          }
        ];
      });
  }, [deals, data, leads, clientById, can, inScope, f, t]);
  const count = (s: string) => f.number(rows.filter((r) => r.status === s).length);

  const rowActions = (r: SiteSurvey) => (
    <>
      <Button
        size="xs"
        variant="ghost"
        icon={<PaperclipIcon />}
        aria-label={t('surveys.attachment.title')}
        onClick={() => setFilesOf(r.id)}
      >
        {f.number(r.attachments?.length ?? 0)}
      </Button>
      {r.status !== 'completed' && (
        <>
          <Button
            size="xs"
            icon={<CalendarPlusIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => setScheduling(r)}
          >
            {r.status === 'scheduled' ? t('surveys.cancel.reschedule') : t('surveys.schedule')}
          </Button>
          {r.status === 'scheduled' && (
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setCancelling(r)}
            >
              {t('surveys.cancel.action')}
            </Button>
          )}
          <Button
            size="xs"
            variant="primary"
            icon={<ClipboardCheckIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => setCompleting(r)}
          >
            {t('surveys.complete')}
          </Button>
        </>
      )}
    </>
  );

  const columns = useMemo<ColumnDef<SiteSurvey>[]>(
    () => [
      k.code(t('surveys.col.code'), (r) => r.code),
      k.client(t('surveys.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('title', t('surveys.col.title'), (r) => f.l(r.title)),
      k.label(
        'city',
        t('surveys.col.city'),
        (r) => r.cityId,
        (r) => f.l(cityById[r.cityId].name)
      ),
      k.text('address', t('crmForms.survey.address'), (r) => r.siteAddress ?? ''),
      k.employee('engineer', t('surveys.col.engineer'), (r) => r.engineerId),
      k.systems(t('leads.col.systems'), (r) => r.systems),
      k.status('status', t('surveys.col.status'), (r) => r.status),
      k.date('scheduled', t('surveys.col.scheduled'), (r) => r.scheduledAt),
      k.date('completed', t('surveys.col.completed'), (r) => r.completedAt),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, noAccess]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('surveys.title')}
        description={ownDataOnly ? t('surveys.subtitleOwn') : t('surveys.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setRequesting(true)}
            disabledReason={can('presales', 'create') ? undefined : noAccess}
          >
            {t('crmForms.survey.new')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.requested'), value: count('requested') },
          { label: t('status.scheduled'), value: count('scheduled') },
          { label: t('status.completed'), value: count('completed') },
          { label: t('common.total'), value: f.number(rows.length) }
        ]}
      />

      <DataTable<SiteSurvey>
        key={search.survey ?? 'all'}
        initialFilters={search.survey ? [{ id: 'code', value: search.survey }] : undefined}
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="siteSurveys"
        exportName="site-surveys"
        exportTitle={t('surveys.title')}
        canExport={can('presales', 'export')}
        searchPlaceholder={t('surveys.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('surveys.col.status'),
            options: ['requested', 'scheduled', 'completed'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'engineer',
            label: t('surveys.col.engineer'),
            options: engineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        emptyState={
          <EmptyState icon={MapPinIcon} title={t('surveys.emptyTitle')} description={t('surveys.emptyBody')} />
        }
      />

      <FormDialog
        schema={surveyScheduleSchema}
        serverError={schedule.error}
        open={scheduling !== null}
        onClose={() => setScheduling(null)}
        title={t('surveys.schedule')}
        description={scheduling?.code}
        submitLabel={t('surveys.schedule')}
        busy={schedule.isPending}
        initial={{ engineerId: scheduling?.engineerId ?? '', date: scheduling?.scheduledAt?.slice(0, 10) ?? '' }}
        fields={[
          { name: 'date', label: t('surveys.col.scheduled'), type: 'date', required: true },
          {
            name: 'engineerId',
            label: t('surveys.col.engineer'),
            type: 'select',
            required: true,
            options: engineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        onSubmit={(v) =>
          scheduling &&
          schedule.mutate(
            { id: scheduling.id, date: new Date(v.date).toISOString(), engineerId: v.engineerId },
            {
              onSuccess: () => {
                toast.success(t('surveys.scheduledToast'), { description: t('surveys.taskRaised') });
                setScheduling(null);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />

      <FormDialog
        schema={surveyResultSchema(completing?.systems ?? [])}
        serverError={complete.error}
        open={completing !== null}
        onClose={() => setCompleting(null)}
        title={t('surveys.completeTitle')}
        description={t('surveys.completeBody')}
        submitLabel={t('surveys.complete')}
        busy={complete.isPending}
        initial={{
          floors: String(completing?.floors ?? 1),
          areaSqm: String(completing?.areaSqm || ''),
          ...Object.fromEntries((completing?.systems ?? []).map((s) => [s, String(completing?.points[s] ?? 8)]))
        }}
        fields={[
          { name: 'floors', label: t('surveys.floors'), type: 'quantity', required: true },
          { name: 'areaSqm', label: t('surveys.area'), type: 'quantity', decimals: 1, required: true },
          ...(completing?.systems ?? []).map((s) => ({
            name: s,
            label: t('surveys.points', { system: f.l(systemById[s].label) }),
            type: 'quantity' as const,
            required: true
          })),
          { name: 'notes', label: t('surveys.notes'), type: 'textarea' as const }
        ]}
        onSubmit={(v) =>
          completing &&
          complete.mutate(
            {
              id: completing.id,
              result: {
                floors: v.floors,
                areaSqm: v.areaSqm,
                notes: v.notes,
                points: Object.fromEntries(
                  completing.systems.map((s: SystemId) => [s, (v as unknown as Record<string, number>)[s] ?? 0])
                )
              }
            },
            {
              onSuccess: ({ boq }) => {
                toast.success(t('surveys.completedToast', { code: boq.code }), {
                  description: t('surveys.completedBody'),
                  action: {
                    label: t('surveys.openBoq'),
                    onClick: () => navigate({ to: '/presales/boq/$code', params: { code: boq.code } })
                  }
                });
                setCompleting(null);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />

      <FormDialog
        schema={surveyRequestSchema}
        serverError={request.error}
        open={requesting}
        onClose={() => setRequesting(false)}
        title={t('crmForms.survey.title')}
        description={t('crmForms.survey.hint')}
        submitLabel={t('surveys.schedule')}
        busy={request.isPending}
        initial={{ engineerId: engineers.some((e) => e.id === user.id) ? user.id : '' }}
        fields={[
          {
            name: 'dealId',
            label: t('crmForms.survey.deal'),
            type: 'select',
            required: true,
            full: true,
            options: dealOptions,
            hint: dealOptions.length === 0 ? t('crmForms.survey.none') : undefined
          },
          { name: 'siteAddress', label: t('crmForms.survey.address'), required: true, full: true },
          { name: 'date', label: t('crmForms.survey.date'), type: 'date', required: true },
          {
            name: 'engineerId',
            label: t('surveys.col.engineer'),
            type: 'select',
            required: true,
            options: engineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        onSubmit={(v) =>
          request.mutate(
            { ...v, date: new Date(v.date).toISOString() },
            {
              onSuccess: (survey) => {
                toast.success(t('crmForms.survey.scheduled', { code: survey.code }), {
                  description: t('surveys.taskRaised')
                });
                setRequesting(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      {details.record && (
        <SurveyDetails
          survey={details.record}
          onClose={details.close}
          clientName={f.l(clientById(details.record.clientId)?.name)}
          engineerName={f.l(employeeById(details.record.engineerId)?.name)}
          links={recordLinks([
            { nav: 'clients', label: t('recSales.client'), to: `/clients/${details.record.clientId}` },
            {
              nav: 'pipeline',
              label: t('recSales.deal'),
              to: details.record.dealId && `/sales/pipeline?open=${details.record.dealId}`
            },
            ...(boqs ?? [])
              .filter((b) => b.surveyCode === details.record?.code)
              .map((b) => ({ nav: 'boq', label: `${t('recSales.boq')} ${b.code}`, to: `/presales/boq/${b.code}` }))
          ])}
          actions={<div className="flex flex-wrap items-center gap-1.5">{rowActions(details.record)}</div>}
        />
      )}

      <SurveyAttachmentsDialog
        survey={rows.find((r) => r.id === filesOf) ?? null}
        canEdit={canEdit}
        onClose={() => setFilesOf(null)}
      />
      <FormDialog
        key={`cancel-${cancelling?.id ?? 'none'}`}
        schema={reasonSchema}
        serverError={cancelVisit.error}
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('surveys.cancel.title')}
        description={
          cancelling?.scheduledAt ? `${cancelling.code} · ${f.date(cancelling.scheduledAt)}` : cancelling?.code
        }
        submitLabel={t('surveys.cancel.action')}
        submitTone="danger"
        busy={cancelVisit.isPending}
        fields={[
          {
            name: 'reason',
            label: t('surveys.cancel.reason'),
            type: 'textarea',
            required: true,
            hint: t('surveys.cancel.hint')
          }
        ]}
        onSubmit={(v) =>
          cancelling &&
          cancelVisit.mutate(
            { id: cancelling.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('surveys.cancel.done', { code: cancelling.code }));
                setCancelling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
