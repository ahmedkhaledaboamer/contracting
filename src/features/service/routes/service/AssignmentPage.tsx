import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { UserCheckIcon } from 'lucide-react';
import type { Ticket } from '../../../../types/backoffice';
import type { TicketPriority } from '../../../../types/records';
import { errorText } from '../../../../lib/api/errorText';
import { systemById } from '../../../../config/systems';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import { Avatar } from '../../../../components/ui/Avatar';
import { Badge } from '../../../../components/ui/Badge';
import { Button } from '../../../../components/ui/Button';
import { Card, CardHeader } from '../../../../components/ui/Card';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { Select } from '../../../../components/ui/Input';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { useTickets, useTechnicianSuggestions } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { travel } from '../../../maps/geo';
import { clientSite } from '../../../maps/sites';
import { useEmployeeById, useTeams, useMaintenanceTeam, useClientById, useFeature } from '../../../../hooks/useLookups';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { assignsTickets, byId, byCode, open, priorities } from './shared';
import { SlaTimer } from './ticketParts';
import { TicketDialog } from './TicketDialog';

export function AssignmentPage() {
  const employeeById = useEmployeeById();
  const { skills } = useTeams();
  const maintenanceTeam = useMaintenanceTeam();
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const { data, isLoading, isError, refetch } = useTickets();
  const assign = useCommand(serviceRepository.assignTicket);
  const { data: suggestions } = useTechnicianSuggestions();
  const [priorityOf, setPriorityOf] = useState<Record<string, TicketPriority>>({});
  const canAssign = assignsTickets(role);
  const { record: viewing, open: openTicket, close } = useOpenRecord(data, byId, { keys: byCode });
  const rows = data ?? [];
  const waiting = rows.filter((x) => x.status === 'open');
  const load = (id: string) => rows.filter((x) => x.techId === id && open(x)).length;
  // INT-04: the estimated drive for a technician from the job they are on (or next) to the ticket's site, while
  // Settings › Features has maps on.
  const clientById = useClientById();
  const mapsOn = useFeature('maps');
  const techAt = (techId: string) => {
    const job = rows
      .filter((x) => x.techId === techId && (x.status === 'inProgress' || x.status === 'assigned'))
      .sort((a, b) =>
        a.status === b.status ? b.openedAt.localeCompare(a.openedAt) : a.status === 'inProgress' ? -1 : 1
      )[0];
    return job ? (clientSite(clientById(job.clientId))?.point ?? null) : null;
  };
  const driveFor = (techId: string, ticket: Ticket) => {
    if (!mapsOn) return null;
    const from = techAt(techId);
    const to = clientSite(clientById(ticket.clientId));
    return from && to ? { ...travel(from, to.point), approximate: to.approximate } : null;
  };

  return (
    <div className={page}>
      <PageHeader title={t('svc.assign.title')} description={t('svc.assign.subtitle')} />
      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
          <Card>
            <CardHeader
              title={t('svc.assign.waiting')}
              subtitle={t('svc.assign.count', { n: f.number(waiting.length) })}
            />
            {waiting.length === 0 ? (
              <EmptyState icon={UserCheckIcon} title={t('svc.assign.emptyTitle')} className="py-8" />
            ) : (
              <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
                {waiting.map((x) => {
                  const best = suggestions?.[x.system];
                  return (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openTicket(x)}
                          className="block max-w-full truncate text-start font-medium hover:text-accent hover:underline"
                        >
                          <span className="me-1.5 font-mono text-xs text-fg-subtle">{x.code}</span>
                          {f.l(x.subject)}
                        </button>
                        <span className="block text-xs text-fg-subtle">
                          {f.l(systemById[x.system].label)} · <SlaTimer ticket={x} />
                          {(() => {
                            const drive = best ? driveFor(best, x) : null;
                            return drive
                              ? ` · ${t('maps.assign.drive', {
                                  name: f.l(employeeById(best ?? '')?.name).split(' ')[0],
                                  km: f.number(drive.km),
                                  min: f.number(drive.minutes)
                                })}${drive.approximate ? ` (${t('maps.approximate')})` : ''}`
                              : '';
                          })()}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Select
                          aria-label={t('design.col.priority')}
                          className="h-7 w-28 text-xs"
                          disabled={!canAssign}
                          value={priorityOf[x.id] ?? x.priority}
                          onChange={(e) => setPriorityOf((s) => ({ ...s, [x.id]: e.target.value as TicketPriority }))}
                        >
                          {priorities.map((p) => (
                            <option key={p} value={p}>
                              {t(`status.${p}`)}
                            </option>
                          ))}
                        </Select>
                        {best && (
                          <Button
                            size="xs"
                            variant="primary"
                            disabledReason={canAssign ? undefined : t('svc.rules.managerOnly')}
                            onClick={() =>
                              assign.mutate(
                                { id: x.id, techId: best, priority: priorityOf[x.id] ?? x.priority },
                                {
                                  onSuccess: () => toast.success(t('common.updated')),
                                  onError: (error) => toast.error(errorText(t, error))
                                }
                              )
                            }
                          >
                            {t('svc.assign.to', { name: f.l(employeeById(best)?.name).split(' ')[0] })}
                          </Button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title={t('svc.assign.team')} />
            <ul className="space-y-2.5 px-5 pb-4 text-[13px]">
              {maintenanceTeam.map((e) => (
                <li key={e.id} className="flex items-center gap-2.5">
                  <Avatar name={f.l(e.name)} seed={e.id} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{f.l(e.name)}</span>
                    <span className="block truncate text-[11px] text-fg-subtle">
                      {(skills[e.id] ?? []).map((s) => f.l(systemById[s].label)).join(' · ')}
                    </span>
                  </span>
                  <Badge tone={load(e.id) > 3 ? 'warning' : 'success'}>
                    {t('svc.assign.open', { n: f.number(load(e.id)) })}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      <TicketDialog ticket={viewing} onClose={close} />
    </div>
  );
}
