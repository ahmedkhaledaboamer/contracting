import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { UserCheckIcon, PlusIcon, LifeBuoyIcon } from 'lucide-react';
import type { SystemId } from '../../../../types/domain';
import type { Ticket, TicketKind } from '../../../../types/backoffice';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { errorText } from '../../../../lib/api/errorText';
import { systems } from '../../../../config/systems';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useTickets, useDevices, useTechnicianSuggestions } from '../../../backoffice/api';
import { currentTime } from '../../../../lib/dates';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useEmployeeById, useClientList, useProjectList } from '../../../../hooks/useLookups';
import { ticketSchema } from '../../schemas';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseTicketsSearch, matchesTicketSearch } from '../../../../lib/drilldownSearch';
import { type FilterChip, FilterChips } from '../../../../components/ui/FilterChips';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { assignsTickets, byId, byCode, isNamed, useCloseNamed, priorities } from './shared';
import { SlaTimer } from './ticketParts';
import { TicketDialog } from './TicketDialog';

type Mode = 'all' | 'complaint' | 'request' | 'corrective';

function TicketsScreen({ mode }: { mode: Mode }) {
  const employeeById = useEmployeeById();
  const clients = useClientList();
  const allProjects = useProjectList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role } = usePermission();
  const k = useColumnKit<Ticket>();
  const { data, isLoading, isError, refetch } = useTickets();
  const devices = useDevices();
  const add = useCommand(serviceRepository.createTicket);
  const assign = useCommand(serviceRepository.assignTicket);
  const { data: suggestions } = useTechnicianSuggestions();
  const [adding, setAdding] = useState(false);
  // Quick New › Ticket lands on /service/tickets and opens the form at once.
  usePendingForm('ticket', () => setAdding(true));
  const drill = useDrilldownSearch(parseTicketsSearch);
  const rows = useMemo(() => {
    const nowIso = new Date(currentTime()).toISOString();
    return (data ?? []).filter(
      (x) =>
        (mode === 'all' ||
          (mode === 'corrective' ? x.maintenance === 'corrective' && x.kind === 'ticket' : x.kind === mode)) &&
        matchesTicketSearch(x, drill.search, nowIso)
    );
  }, [data, mode, drill.search]);
  const kindDefault: TicketKind = mode === 'complaint' ? 'complaint' : mode === 'request' ? 'request' : 'ticket';
  const canAssign = assignsTickets(role);
  const breached = rows.filter((x) => !x.firstResponseAt && x.slaDue < new Date().toISOString()).length;
  // `?open=<id>` (or an older `?ticket=` link) opens the ticket, looked up in all tickets, not the filtered list.
  const { record: viewing, open: openTicket, close } = useOpenRecord(data, byId, { keys: byCode });
  useOpenNamed(data, drill.search.ticket, isNamed, openTicket);
  const closeTicket = useCloseNamed('ticket', Boolean(drill.search.ticket), close);
  const chips: FilterChip[] = [
    ...(drill.search.status
      ? [
          {
            key: 'status',
            label: t('finance.inv.status'),
            value:
              drill.search.status === 'breached'
                ? t('svc.breached')
                : drill.search.status === 'unresolved'
                  ? t('drill.unresolved')
                  : t(`status.${drill.search.status}`)
          }
        ]
      : []),
    ...(drill.search.priority
      ? [{ key: 'priority', label: t('design.col.priority'), value: t(`status.${drill.search.priority}`) }]
      : []),
    ...(drill.search.tech
      ? [
          {
            key: 'tech',
            label: t('svc.col.tech'),
            value: f.l(employeeById(drill.search.tech)?.name) || drill.search.tech
          }
        ]
      : []),
    ...(drill.search.project
      ? [
          {
            key: 'project',
            label: t('svcRep.col.project'),
            value: allProjects.find((p) => p.id === drill.search.project)?.code ?? drill.search.project
          }
        ]
      : [])
  ];

  const columns = useMemo<ColumnDef<Ticket>[]>(
    () => [
      k.code(t('svc.col.code'), (r) => r.code),
      k.client(t('svc.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('subject', t('svc.col.subject'), (r) => f.l(r.subject), true),
      k.label(
        'kind',
        t('svc.col.kind'),
        (r) => r.kind,
        (r) => t(`svc.kind.${r.kind}`)
      ),
      k.status('priority', t('design.col.priority'), (r) => r.priority),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.label(
        'warranty',
        t('svc.warrantyStatus.title'),
        (r) => r.warranty ?? '',
        (r) => (r.warranty ? t(`svc.warrantyStatus.${r.warranty}`) : '—')
      ),
      {
        id: 'sla',
        accessorFn: (r) => new Date(r.slaDue).getTime(),
        header: t('svc.col.sla'),
        meta: { label: t('svc.col.sla'), exportValue: (r) => r.slaDue.slice(0, 16) },
        cell: ({ row }) => <SlaTimer ticket={row.original} />
      },
      k.text('tech', t('svc.col.tech'), (r) => (r.techId ? f.l(employeeById(r.techId)?.name) : '—')),
      k.actions((r) =>
        r.status === 'open' ? (
          <Button
            size="xs"
            icon={<UserCheckIcon />}
            disabledReason={
              !canAssign
                ? t('svc.rules.managerOnly')
                : !suggestions?.[r.system]
                  ? t('svc.rules.noSuggestion')
                  : undefined
            }
            onClick={() =>
              assign.mutate(
                { id: r.id, techId: suggestions?.[r.system] ?? '' },
                {
                  onSuccess: (x) => toast.success(t('svc.assigned', { name: f.l(employeeById(x.techId ?? '')?.name) })),
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('svc.autoAssign')}
          </Button>
        ) : null
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canAssign, suggestions, employeeById]
  );

  const title = t(`svc.title.${mode}`);

  return (
    <div className={page}>
      <PageHeader
        title={title}
        description={t(`svc.subtitle.${mode}`)}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('maintenance', 'create') ? undefined : t('common.noPermission')}
          >
            {t('svc.new')}
          </Button>
        }
      />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.open'), value: f.number(rows.filter((x) => x.status === 'open').length) },
          {
            label: t('status.inProgress'),
            value: f.number(rows.filter((x) => x.status === 'inProgress' || x.status === 'assigned').length)
          },
          { label: t('svc.breached'), value: f.number(breached) },
          {
            label: t('svc.closure.awaitingShort'),
            value: f.number(rows.filter((x) => x.status === 'resolved').length)
          },
          { label: t('status.closed'), value: f.number(rows.filter((x) => x.status === 'closed').length) }
        ]}
      />

      <DataTable<Ticket>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="serviceTickets"
        exportName={`service-${mode}`}
        exportTitle={title}
        canExport={can('maintenance', 'export')}
        searchPlaceholder={t('svc.search')}
        onRowClick={openTicket}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['open', 'assigned', 'inProgress', 'resolved', 'closed'].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          },
          {
            columnId: 'priority',
            label: t('design.col.priority'),
            options: priorities.map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'warranty',
            label: t('svc.warrantyStatus.title'),
            options: (['inWarranty', 'expired', 'amc'] as const).map((v) => ({
              value: v,
              label: t(`svc.warrantyStatus.${v}`)
            }))
          }
        ]}
        emptyState={<EmptyState icon={LifeBuoyIcon} title={t('svc.emptyTitle')} description={t('svc.emptyBody')} />}
      />

      <TicketDialog ticket={viewing} onClose={closeTicket} />
      <FormDialog
        schema={ticketSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('svc.new')}
        description={t('svc.newHint')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        initial={{ kind: kindDefault }}
        fields={[
          { name: 'subject', label: t('svc.col.subject'), required: true, full: true },
          {
            name: 'clientId',
            label: t('svc.col.client'),
            type: 'select',
            required: true,
            full: true,
            options: clients.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          {
            name: 'kind',
            label: t('svc.col.kind'),
            type: 'select',
            required: true,
            options: ['ticket', 'complaint', 'request'].map((v) => ({ value: v, label: t(`svc.kind.${v}`) }))
          },
          {
            name: 'serial',
            label: t('svc.device.label'),
            type: 'select',
            full: true,
            hint: t('svc.device.hint'),
            options: (devices.data ?? []).map((d) => ({
              value: d.serial,
              label: `${d.serial} · ${d.model} · ${allProjects.find((p) => p.id === d.projectId)?.code ?? ''}`
            }))
          },
          {
            name: 'system',
            label: t('materials.col.system'),
            type: 'select',
            required: true,
            full: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          {
            name: 'description',
            label: t('svc.ticketEdit.description'),
            type: 'textarea',
            full: true,
            placeholder: t('svc.ticketEdit.descriptionPlaceholder')
          }
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              kind: v.kind,
              clientId: v.clientId,
              system: v.system as SystemId,
              subject: { en: v.subject, ar: v.subject },
              serial: v.serial || undefined,
              description: v.description ? { en: v.description, ar: v.description } : undefined
            },
            {
              onSuccess: (x) => {
                toast.success(t('svc.created', { code: x.code }));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}

export const TicketsPage = () => <TicketsScreen mode="all" />;
export const ComplaintsPage = () => <TicketsScreen mode="complaint" />;
export const RequestsPage = () => <TicketsScreen mode="request" />;
export const CorrectivePage = () => <TicketsScreen mode="corrective" />;
