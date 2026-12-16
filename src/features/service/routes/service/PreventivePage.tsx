import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { CheckIcon, PlusIcon, CalendarCheckIcon } from 'lucide-react';
import type { PreventiveVisit } from '../../../../types/backoffice';
import { ServiceWorkCard } from '../../components/ServiceWorkCard';
import { VisitReportView, VisitReportDialog } from '../../components/VisitReports';
import { isMissed } from '../../visitRules';
import { errorText } from '../../../../lib/api/errorText';
import { localToday } from '../../amcTerms';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { type FormField, FormDialog } from '../../../../components/ui/FormDialog';
import { MonthCalendar } from '../../../../components/ui/MonthCalendar';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useVisits, useAmc } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useClientById, useMaintenanceTeam, useEmployeeById } from '../../../../hooks/useLookups';
import { visitScheduleSchema, visitRescheduleSchema } from '../../schemas';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parsePreventiveSearch } from '../../../../lib/drilldownSearch';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { byId, byCode, isNamed, useCloseNamed, useRelatedLinks } from './shared';

export function PreventivePage() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<PreventiveVisit>();
  const { data, isLoading, isError, refetch } = useVisits();
  const amcs = useAmc();
  const team = useMaintenanceTeam();
  const schedule = useCommand(serviceRepository.schedulePreventiveVisit);
  const reschedule = useCommand(serviceRepository.reschedulePreventiveVisit);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<PreventiveVisit | null>(null);
  const [completing, setCompleting] = useState<PreventiveVisit | null>(null);
  const employeeById = useEmployeeById();
  // A row or calendar item opens its visit through the URL (`?open=<id>`), so the link can be shared. An older
  // `?visit=<id>` link (the workspace calendar) opens it too.
  const drill = useDrilldownSearch(parsePreventiveSearch);
  const rows = data ?? [];
  const { record: opened, open: openVisit, close } = useOpenRecord(data, byId, { keys: byCode });
  useOpenNamed(data, drill.search.visit, isNamed, openVisit);
  const closeOpened = useCloseNamed('visit', Boolean(drill.search.visit), close);
  const related = useRelatedLinks();
  const today = localToday();
  const canEdit = can('maintenance', 'edit');
  const noAccess = canEdit ? undefined : t('common.noPermission');
  // Contracts still covering today or later can take a visit.
  const bookable = (amcs.data ?? []).filter((a) => a.endDate >= today);

  const columns = useMemo<ColumnDef<PreventiveVisit>[]>(
    () => [
      k.code(t('svc.visit.code'), (r) => r.code),
      k.client(t('svc.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.employee('engineer', t('svc.col.tech'), (r) => r.engineerId),
      k.date('date', t('svc.visit.date'), (r) => r.date),
      k.status('status', t('finance.inv.status'), (r) => (isMissed(r) ? 'missed' : r.status)),
      k.actions((r) =>
        r.status === 'done' ? null : (
          <div className="flex justify-end gap-1.5">
            <Button size="xs" variant="ghost" disabledReason={noAccess} onClick={() => setMoving(r)}>
              {t('svc.schedule.reschedule')}
            </Button>
            <Button size="xs" icon={<CheckIcon />} disabledReason={noAccess} onClick={() => setCompleting(r)}>
              {t('svc.visit.complete')}
            </Button>
          </div>
        )
      )
    ],

    [k, t, noAccess]
  );

  const engineerField: FormField = {
    name: 'engineerId',
    label: t('svc.schedule.engineer'),
    type: 'select',
    required: true,
    options: team.map((e) => ({ value: e.id, label: f.l(e.name) }))
  };
  const scheduleFields: FormField[] = [
    { name: 'date', label: t('svc.schedule.date'), type: 'date', required: true },
    engineerField,
    { name: 'note', label: t('svc.schedule.note'), full: true }
  ];
  const missed = rows.filter((v) => isMissed(v, today)).length;

  return (
    <div className={page}>
      <PageHeader
        title={t('svc.visit.title')}
        description={t('svc.visit.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={noAccess ?? (bookable.length === 0 ? t('svc.schedule.noAmc') : undefined)}
          >
            {t('svc.schedule.new')}
          </Button>
        }
      />
      <FormDialog
        schema={visitScheduleSchema}
        serverError={schedule.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('svc.schedule.title')}
        description={t('svc.schedule.hint')}
        submitLabel={t('svc.schedule.new')}
        busy={schedule.isPending}
        initial={{ date: today }}
        fields={[
          {
            name: 'amcId',
            label: t('svc.schedule.amc'),
            type: 'select',
            required: true,
            full: true,
            options: bookable.map((a) => ({
              value: a.id,
              label: `${a.code} · ${f.l(clientById(a.clientId)?.name)} · ${f.date(a.endDate)}`
            }))
          },
          ...scheduleFields
        ]}
        onSubmit={(v) =>
          schedule.mutate(
            { amcId: v.amcId, date: v.date.slice(0, 10), engineerId: v.engineerId, note: v.note },
            {
              onSuccess: (visit) => {
                toast.success(t('svc.schedule.scheduled', { code: visit.code }));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={moving?.id ?? 'moving-none'}
        schema={visitRescheduleSchema}
        serverError={reschedule.error}
        open={moving !== null}
        onClose={() => setMoving(null)}
        title={t('svc.schedule.rescheduleTitle', { code: moving?.code ?? '' })}
        description={t('svc.schedule.hint')}
        submitLabel={t('svc.schedule.reschedule')}
        busy={reschedule.isPending}
        initial={
          moving
            ? { date: moving.date.slice(0, 10), engineerId: moving.engineerId, note: moving.note ?? '' }
            : undefined
        }
        fields={[
          ...scheduleFields,
          {
            name: 'reason',
            label: t('svc.schedule.moveReason'),
            type: 'textarea',
            required: true,
            full: true,
            showWhen: (v) => v.date !== moving?.date.slice(0, 10)
          }
        ]}
        onSubmit={(v) =>
          moving &&
          reschedule.mutate(
            { id: moving.id, date: v.date.slice(0, 10), engineerId: v.engineerId, note: v.note, reason: v.reason },
            {
              onSuccess: (visit) => {
                toast.success(t('svc.schedule.rescheduled', { date: f.date(visit.date) }));
                setMoving(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <RecordDetails
        open={opened !== null && moving === null && completing === null}
        onClose={closeOpened}
        size="md"
        title={opened ? t('svc.visit.detailTitle', { code: opened.code }) : ''}
        subtitle={opened ? <StatusBadge status={isMissed(opened, today) ? 'missed' : opened.status} /> : undefined}
        fields={
          opened
            ? [
                { label: t('svc.col.client'), value: f.l(clientById(opened.clientId)?.name) },
                { label: t('svc.visit.date'), value: f.date(opened.date) },
                { label: t('svc.col.tech'), value: f.l(employeeById(opened.engineerId)?.name) },
                {
                  label: t('svc.schedule.amc'),
                  value: (
                    <span className="font-mono text-xs">
                      {(amcs.data ?? []).find((a) => a.id === opened.amcId)?.code ?? '—'}
                    </span>
                  )
                },
                ...(opened.note ? [{ label: t('svc.schedule.note'), value: opened.note, full: true }] : [])
              ]
            : []
        }
        links={
          opened
            ? related([
                {
                  label: `${t('svc.schedule.amc')}: ${(amcs.data ?? []).find((a) => a.id === opened.amcId)?.code ?? ''}`,
                  to: `/service/amc?open=${encodeURIComponent(opened.amcId)}`
                },
                {
                  label: `${t('svc.col.client')}: ${f.l(clientById(opened.clientId)?.name)}`,
                  to: `/clients/${encodeURIComponent(opened.clientId)}`
                }
              ])
            : undefined
        }
        actions={
          opened?.status === 'scheduled' ? (
            <>
              <Button size="sm" disabledReason={noAccess} onClick={() => setMoving(opened)}>
                {t('svc.schedule.reschedule')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<CheckIcon />}
                disabledReason={noAccess}
                onClick={() => setCompleting(opened)}
              >
                {t('svc.visit.complete')}
              </Button>
            </>
          ) : undefined
        }
      >
        {opened && <VisitReportView visit={opened} onResend={() => setCompleting(opened)} />}
        {opened && <ServiceWorkCard key={opened.id} visit={opened} />}
      </RecordDetails>
      {completing && <VisitReportDialog key={completing.id} visit={completing} onClose={() => setCompleting(null)} />}
      {missed > 0 && (
        <p role="status" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-[13px]">
          {t('svc.visit.missedBanner', { n: f.number(missed) })}
        </p>
      )}
      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={CalendarCheckIcon} title={t('svc.visit.emptyTitle')} />
        </Card>
      ) : (
        <MonthCalendar
          items={rows.map((v) => ({
            id: v.id,
            date: v.date,
            title: `${v.code} · ${f.l(clientById(v.clientId)?.name)}`,
            dot: v.status === 'done' ? 'bg-emerald-500' : isMissed(v, today) ? 'bg-red-500' : 'bg-cyan-500',
            onClick: () => openVisit(v)
          }))}
        />
      )}
      <DataTable<PreventiveVisit>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="preventive-visits"
        importEntity="preventiveVisits"
        onRowClick={openVisit}
        exportTitle={t('svc.visit.title')}
        canExport={can('maintenance', 'export')}
        searchPlaceholder={t('svc.visit.search')}
        initialSorting={[{ id: 'date', desc: false }]}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['scheduled', 'missed', 'done'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={CalendarCheckIcon} title={t('svc.visit.emptyTitle')} />}
      />
    </div>
  );
}
