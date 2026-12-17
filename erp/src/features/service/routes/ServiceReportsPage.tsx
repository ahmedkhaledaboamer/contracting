import { useCallback, useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { RepeatIcon, TimerIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { Ticket } from '../../../types/backoffice';
import { systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useEmployeeById, useMaintenanceTeam, useProjectList, useSettings } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import {
  DEFAULT_REPEAT_WINDOW,
  parseServiceReportsSearch,
  reportPeriods,
  ticketPriorities,
  type ReportPeriod,
  type ServiceReportTab,
  type TicketPriorityFilter
} from '../../../lib/drilldownSearch';
import { periodsFor } from '../../../utils/periods';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Tabs } from '../../../components/ui/Tabs';
import { useTickets } from '../../backoffice/api';
import { warrantyTone } from '../warranty';
import {
  breachesByPriority,
  breachesByTechnician,
  repeatFaults,
  slaBreaches,
  type RepeatFault,
  type SlaBreach
} from '../reports';

const windows = [30, 60, 90, 180, 365];
const priorityOrder: TicketPriorityFilter[] = ['critical', 'high', 'medium', 'low'];

/** Opens the ticket on the tickets screen. */
function TicketLink({ ticket }: { ticket: Pick<Ticket, 'id' | 'code'> }) {
  return (
    <Link
      to="/service/tickets"
      search={{ ticket: ticket.id }}
      onClick={(e) => e.stopPropagation()}
      className="font-mono text-xs text-accent hover:underline"
    >
      {ticket.code}
    </Link>
  );
}

export function ServiceReportsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const employeeById = useEmployeeById();
  const team = useMaintenanceTeam();
  const projects = useProjectList();
  const { appSettings } = useSettings();
  const { data, isLoading, isError, refetch } = useTickets();
  const { search, update, remove, clear } = useDrilldownSearch(parseServiceReportsSearch);
  const tab: ServiceReportTab = search.tab ?? 'breaches';
  const period: ReportPeriod = search.period ?? 'all';
  const windowDays = search.window ?? DEFAULT_REPEAT_WINDOW;
  const projectCode = useCallback((id?: string) => projects.find((p) => p.id === id)?.code ?? '', [projects]);
  const hours = useCallback((n: number) => t('svcRep.hours', { n: f.number(n, { maximumFractionDigits: 1 }) }), [t, f]);
  const stamp = useCallback(
    (iso?: string) =>
      iso ? f.dateWith(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—',
    [f]
  );

  const inScope = useMemo(() => {
    const range = period === 'all' ? undefined : periodsFor(period, currentTime()).current;
    return (data ?? []).filter((x) => {
      if (search.project && x.projectId !== search.project) return false;
      if (!range) return true;
      const opened = new Date(x.openedAt).getTime();
      return opened >= range.start && opened < range.end;
    });
  }, [data, period, search.project]);

  const allBreaches = useMemo(() => slaBreaches(inScope, appSettings, currentTime()), [inScope, appSettings]);
  const breaches = useMemo(
    () =>
      allBreaches.filter(
        (r) =>
          (!search.priority || r.ticket.priority === search.priority) &&
          (!search.tech || r.ticket.techId === search.tech)
      ),
    [allBreaches, search.priority, search.tech]
  );
  const byPriority = breachesByPriority(breaches);
  const byTech = breachesByTechnician(breaches);
  const repeats = useMemo(() => repeatFaults(inScope, windowDays), [inScope, windowDays]);

  const k = useColumnKit<SlaBreach>();
  const breachColumns = useMemo<ColumnDef<SlaBreach>[]>(
    () => [
      {
        id: 'code',
        accessorFn: (r) => r.ticket.code,
        header: t('svcRep.col.ticket'),
        meta: { label: t('svcRep.col.ticket') },
        cell: ({ row }) => <TicketLink ticket={row.original.ticket} />
      },
      k.client(t('svc.col.client'), (r) => r.ticket.clientId),
      k.clientPhone((r) => r.ticket.clientId),
      k.code(t('svcRep.col.project'), (r) => projectCode(r.ticket.projectId), 'project'),
      k.status('priority', t('design.col.priority'), (r) => r.ticket.priority),
      {
        id: 'opened',
        accessorFn: (r) => new Date(r.ticket.openedAt).getTime(),
        header: t('svcRep.col.opened'),
        meta: { label: t('svcRep.col.opened'), exportValue: (r) => r.ticket.openedAt.slice(0, 16) },
        cell: ({ row }) => <span className="text-fg-muted">{stamp(row.original.ticket.openedAt)}</span>
      },
      {
        id: 'responded',
        accessorFn: (r) => (r.respondedAt ? new Date(r.respondedAt).getTime() : 0),
        header: t('svcRep.col.responded'),
        meta: {
          label: t('svcRep.col.responded'),
          exportValue: (r) => r.respondedAt?.slice(0, 16) ?? t('svcRep.notResponded')
        },
        cell: ({ row }) =>
          row.original.respondedAt ? (
            <span className="text-fg-muted">{stamp(row.original.respondedAt)}</span>
          ) : (
            <Badge tone="danger" dot>
              {t('svcRep.notResponded')}
            </Badge>
          )
      },
      {
        id: 'response',
        accessorFn: (r) => r.responseHours,
        header: t('svcRep.col.response'),
        meta: {
          label: t('svcRep.col.response'),
          align: 'end',
          exportValue: (r) => Math.round(r.responseHours * 10) / 10
        },
        cell: ({ getValue }) => <span className="tabular-nums">{hours(getValue<number>())}</span>
      },
      {
        id: 'sla',
        accessorFn: (r) => r.slaHours,
        header: t('svcRep.col.sla'),
        meta: { label: t('svcRep.col.sla'), align: 'end' },
        cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{hours(getValue<number>())}</span>
      },
      {
        id: 'breach',
        accessorFn: (r) => r.breachHours,
        header: t('svcRep.col.breachBy'),
        meta: {
          label: t('svcRep.col.breachBy'),
          align: 'end',
          exportValue: (r) => Math.round(r.breachHours * 10) / 10
        },
        cell: ({ getValue }) => (
          <span className="font-medium tabular-nums text-danger">{hours(getValue<number>())}</span>
        )
      },
      k.label(
        'tech',
        t('svc.col.tech'),
        (r) => r.ticket.techId ?? '',
        (r) => (r.ticket.techId ? f.l(employeeById(r.ticket.techId)?.name) : t('svcRep.unassigned'))
      ),
      k.status('status', t('finance.inv.status'), (r) => r.ticket.status)
    ],
    [k, t, f, employeeById, projectCode, hours, stamp]
  );

  const rk = useColumnKit<RepeatFault>();
  const repeatColumns = useMemo<ColumnDef<RepeatFault>[]>(
    () => [
      {
        id: 'device',
        accessorFn: (r) => r.serial ?? t('svcRep.noSerial', { system: f.l(systemById[r.system].label) }),
        header: t('svcRep.col.device'),
        meta: { label: t('svcRep.col.device') },
        cell: ({ row, getValue }) => (
          <span className="block">
            <span className="block font-mono text-xs text-fg">{getValue<string>()}</span>
            <span className="block text-[11px] text-fg-subtle">{f.l(systemById[row.original.system].label)}</span>
          </span>
        )
      },
      rk.code(t('svcRep.col.project'), (r) => projectCode(r.projectId), 'project'),
      rk.client(t('svc.col.client'), (r) => r.clientId),
      rk.clientPhone((r) => r.clientId),
      rk.number('count', t('svcRep.col.tickets'), (r) => r.tickets.length),
      rk.date('first', t('svcRep.col.first'), (r) => r.firstAt),
      rk.date('last', t('svcRep.col.last'), (r) => r.lastAt),
      {
        id: 'issues',
        accessorFn: (r) => r.tickets.map((x) => `${x.code} ${f.l(x.subject)}`).join('; '),
        header: t('svcRep.col.issues'),
        enableSorting: false,
        meta: { label: t('svcRep.col.issues') },
        cell: ({ row }) => (
          <ul className="space-y-0.5 text-xs">
            {row.original.tickets.map((x) => (
              <li key={x.id} className="flex items-center gap-1.5">
                <TicketLink ticket={x} />
                <span className="truncate text-fg-muted">{f.l(x.subject)}</span>
              </li>
            ))}
          </ul>
        )
      },
      {
        id: 'warranty',
        accessorFn: (r) => r.warranty ?? '',
        header: t('svc.warrantyStatus.title'),
        meta: {
          label: t('svc.warrantyStatus.title'),
          exportValue: (r) => (r.warranty ? t(`svc.warrantyStatus.${r.warranty}`) : '—')
        },
        cell: ({ row }) =>
          row.original.warranty ? (
            <Badge tone={warrantyTone[row.original.warranty]} dot>
              {t(`svc.warrantyStatus.${row.original.warranty}`)}
            </Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      }
    ],
    [rk, t, f, projectCode]
  );

  const chips: FilterChip[] = [
    ...(search.period ? [{ key: 'period', label: t('drill.period'), value: t(`drill.periods.${search.period}`) }] : []),
    ...(search.priority
      ? [{ key: 'priority', label: t('design.col.priority'), value: t(`status.${search.priority}`) }]
      : []),
    ...(search.tech
      ? [{ key: 'tech', label: t('svc.col.tech'), value: f.l(employeeById(search.tech)?.name) || search.tech }]
      : []),
    ...(search.project
      ? [{ key: 'project', label: t('svcRep.col.project'), value: projectCode(search.project) || search.project }]
      : []),
    ...(search.window
      ? [{ key: 'window', label: t('svcRep.window'), value: t('svcRep.days', { n: f.number(search.window) }) }]
      : [])
  ];
  const sla = appSettings.slaHours;
  const title = t(`svcRep.tab.${tab}`);
  const toTicket = (id: string) => void navigate({ to: '/service/tickets', search: { ticket: id } });

  return (
    <div className={page}>
      <PageHeader title={t('svcRep.title')} description={t('svcRep.subtitle')} />
      <Tabs<ServiceReportTab>
        value={tab}
        onChange={(id) => update({ tab: id === 'breaches' ? undefined : id })}
        tabs={[
          { id: 'breaches', label: t('svcRep.tab.breaches'), count: isLoading ? undefined : breaches.length },
          { id: 'repeats', label: t('svcRep.tab.repeats'), count: isLoading ? undefined : repeats.length }
        ]}
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-fg-subtle">
          {t('drill.period')}
          <Select
            className="mt-1 h-8 w-40 text-xs"
            value={period}
            onChange={(e) =>
              update({ period: e.target.value === 'all' ? undefined : (e.target.value as ReportPeriod) })
            }
          >
            {reportPeriods.map((p) => (
              <option key={p} value={p}>
                {t(`drill.periods.${p}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('svcRep.col.project')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.project ?? ''}
            onChange={(e) => update({ project: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </Select>
        </label>
        {tab === 'breaches' ? (
          <>
            <label className="text-xs text-fg-subtle">
              {t('design.col.priority')}
              <Select
                className="mt-1 h-8 w-32 text-xs"
                value={search.priority ?? ''}
                onChange={(e) =>
                  update({ priority: (e.target.value || undefined) as TicketPriorityFilter | undefined })
                }
              >
                <option value="">{t('drill.all')}</option>
                {ticketPriorities.map((p) => (
                  <option key={p} value={p}>
                    {t(`status.${p}`)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs text-fg-subtle">
              {t('svc.col.tech')}
              <Select
                className="mt-1 h-8 w-44 text-xs"
                value={search.tech ?? ''}
                onChange={(e) => update({ tech: e.target.value || undefined })}
              >
                <option value="">{t('drill.all')}</option>
                {team.map((e) => (
                  <option key={e.id} value={e.id}>
                    {f.l(e.name)}
                  </option>
                ))}
              </Select>
            </label>
          </>
        ) : (
          <label className="text-xs text-fg-subtle">
            {t('svcRep.window')}
            <Select
              className="mt-1 h-8 w-32 text-xs"
              value={String(windowDays)}
              onChange={(e) => {
                const n = Number(e.target.value);
                update({ window: n === DEFAULT_REPEAT_WINDOW ? undefined : n });
              }}
            >
              {windows.map((n) => (
                <option key={n} value={n}>
                  {t('svcRep.days', { n: f.number(n) })}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof typeof search)} onClear={clear} />

      {tab === 'breaches' ? (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              { label: t('svcRep.tiles.breaches'), value: f.number(breaches.length) },
              {
                label: t('svcRep.tiles.stillOpen'),
                value: f.number(breaches.filter((r) => r.stillOpen).length)
              },
              {
                label: t('svcRep.tiles.worst'),
                value: breaches.length ? hours(Math.max(...breaches.map((r) => r.breachHours))) : '—'
              },
              {
                label: t('svcRep.tiles.rate'),
                value: f.percent(inScope.length ? (allBreaches.length / inScope.length) * 100 : 0, 1),
                sub: t('svcRep.tiles.rateSub', { n: f.number(inScope.length) })
              }
            ]}
          />
          <p className="text-xs text-fg-subtle">
            {t('svcRep.slaNote', {
              critical: f.number(sla.critical),
              high: f.number(sla.high),
              medium: f.number(sla.medium),
              low: f.number(sla.low),
              start: f.number(appSettings.businessHours.start),
              end: f.number(appSettings.businessHours.end)
            })}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title={t('svcRep.byPriority')} />
              <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
                {priorityOrder.map((p) => (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => update({ priority: search.priority === p ? undefined : p })}
                      aria-pressed={search.priority === p}
                      className="flex w-full items-center justify-between gap-3 py-2 text-start hover:text-accent"
                    >
                      <StatusBadge status={p} />
                      <span className="font-semibold tabular-nums">{f.number(byPriority[p] ?? 0)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title={t('svcRep.byTech')} />
              {Object.keys(byTech).length === 0 ? (
                <EmptyState icon={TimerIcon} title={t('svcRep.emptyBreaches')} className="py-6" />
              ) : (
                <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
                  {Object.entries(byTech)
                    .sort((a, b) => b[1] - a[1])
                    .map(([id, n]) => (
                      <li key={id || 'none'}>
                        <button
                          type="button"
                          disabled={!id}
                          onClick={() => update({ tech: search.tech === id ? undefined : id })}
                          aria-pressed={search.tech === id}
                          className="flex w-full items-center justify-between gap-3 py-2 text-start enabled:hover:text-accent"
                        >
                          <span>{id ? f.l(employeeById(id)?.name) : t('svcRep.unassigned')}</span>
                          <span className="font-semibold tabular-nums">{f.number(n)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              )}
            </Card>
          </div>
          <DataTable<SlaBreach>
            data={breaches}
            columns={breachColumns}
            getRowId={(r) => r.ticket.id}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
            pinned={['code']}
            initialSorting={[{ id: 'breach', desc: true }]}
            exportName="sla-breaches"
            exportTitle={title}
            canExport={can('maintenance', 'export')}
            searchPlaceholder={t('svc.search')}
            onRowClick={(r) => toTicket(r.ticket.id)}
            emptyState={<EmptyState icon={TimerIcon} title={t('svcRep.emptyBreaches')} />}
          />
        </>
      ) : (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              { label: t('svcRep.tiles.repeats'), value: f.number(repeats.length) },
              {
                label: t('svcRep.tiles.repeatTickets'),
                value: f.number(repeats.reduce((s, r) => s + r.tickets.length, 0))
              },
              {
                label: t('svc.warrantyStatus.inWarranty'),
                value: f.number(repeats.filter((r) => r.warranty === 'inWarranty').length)
              },
              {
                label: t('svcRep.tiles.noCover'),
                value: f.number(repeats.filter((r) => r.warranty === 'expired').length)
              }
            ]}
          />
          <DataTable<RepeatFault>
            data={repeats}
            columns={repeatColumns}
            getRowId={(r) => r.key}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
            pinned={['device']}
            exportName="repeat-faults"
            exportTitle={title}
            canExport={can('maintenance', 'export')}
            searchPlaceholder={t('svcRep.searchRepeats')}
            onRowClick={(r) => toTicket(r.tickets[r.tickets.length - 1].id)}
            emptyState={
              <EmptyState
                icon={RepeatIcon}
                title={t('svcRep.emptyRepeats')}
                description={t('svcRep.emptyRepeatsBody', { n: f.number(windowDays) })}
              />
            }
          />
        </>
      )}
    </div>
  );
}
