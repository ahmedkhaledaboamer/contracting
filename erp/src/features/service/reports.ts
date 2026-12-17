/**
 * Maintenance reports: SLA breaches (first response in business hours against the priority's SLA from Settings)
 * and repeat faults (the same device, or the same project and system, failing again within a window).
 * Pure functions; the page passes tickets, settings and the current time.
 */
import type { AppSettings } from '../../data/settings';
import type { Ticket, WarrantyStatus } from '../../types/backoffice';
import type { SystemId } from '../../types/domain';
import type { TicketPriority } from '../../types/records';
import { businessHoursBetween } from '../../utils/businessTime';

const DAY = 86_400_000;

/** SLA hours, business hours and (optionally) the public holidays the SLA clock skips. */
export type SlaSettings = Pick<AppSettings, 'businessHours' | 'slaHours'> & Partial<Pick<AppSettings, 'holidays'>>;

/**
 * Working hours between two times, counting only business hours on working days that are not public `holidays`
 * (Dubai time, as `addBusinessHours` does). Zero when `end` is not after `start`.
 */
export { businessHoursBetween };

const isOpen = (t: Pick<Ticket, 'status'>) => t.status !== 'resolved' && t.status !== 'closed';

export interface SlaBreach {
  ticket: Ticket;
  /** SLA for the ticket's priority, in business hours. */
  slaHours: number;
  /** Business hours to the first response; for a ticket still waiting, the business hours so far. */
  responseHours: number;
  /** Business hours over the SLA. */
  breachHours: number;
  /** When the ticket was answered (first response, or resolution if it was never marked answered). */
  respondedAt?: string;
  /** No response yet and the SLA has already passed. */
  stillOpen: boolean;
}

/**
 * Tickets whose first response took longer than their priority's SLA in business hours, plus unanswered open tickets
 * already past it. Resolved or closed tickets without a recorded first response count their resolution time.
 */
export function slaBreaches(tickets: Ticket[], settings: SlaSettings, nowMs: number): SlaBreach[] {
  return tickets.flatMap((ticket) => {
    const slaHours = settings.slaHours[ticket.priority];
    const respondedAt = ticket.firstResponseAt ?? (isOpen(ticket) ? undefined : ticket.resolvedAt);
    if (!respondedAt && !isOpen(ticket)) return [];
    const responseHours = businessHoursBetween(
      ticket.openedAt,
      respondedAt ?? nowMs,
      settings.businessHours,
      (settings.holidays ?? []).map((x) => x.date)
    );
    const breachHours = responseHours - slaHours;
    // A minute's tolerance keeps rounding in stored times from flagging an on-time answer.
    if (breachHours <= 1 / 60) return [];
    return [{ ticket, slaHours, responseHours, breachHours, respondedAt, stillOpen: !respondedAt }];
  });
}

const countBy = <T>(rows: T[], key: (row: T) => string | undefined) =>
  rows.reduce<Record<string, number>>((acc, row) => {
    const k = key(row) ?? '';
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});

export const breachesByPriority = (rows: SlaBreach[]) =>
  countBy(rows, (r) => r.ticket.priority) as Partial<Record<TicketPriority, number>>;
export const breachesByTechnician = (rows: SlaBreach[]) => countBy(rows, (r) => r.ticket.techId);

export interface RepeatFault {
  /** `serial:<serial>` or `project:<projectId>:<system>`. */
  key: string;
  serial?: string;
  projectId?: string;
  clientId: string;
  system: SystemId;
  /** Tickets that repeat within the window, oldest first. */
  tickets: Ticket[];
  firstAt: string;
  lastAt: string;
  /** Cover on the latest ticket. */
  warranty?: WarrantyStatus;
}

/**
 * Groups tickets by device serial, or by project and system when the ticket has no serial, and keeps the tickets
 * that have another ticket of the same group opened within `windowDays` of them. A group with two or more such
 * tickets is a repeat fault. Tickets with neither a serial nor a project cannot be grouped and are left out.
 */
export function repeatFaults(tickets: Ticket[], windowDays: number): RepeatFault[] {
  const groups = new Map<string, Ticket[]>();
  tickets.forEach((t) => {
    const key = t.serial ? `serial:${t.serial}` : t.projectId ? `project:${t.projectId}:${t.system}` : undefined;
    if (!key) return;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  });
  const span = windowDays * DAY;
  const at = (t: Ticket) => new Date(t.openedAt).getTime();
  return [...groups.entries()]
    .flatMap(([key, list]): RepeatFault[] => {
      const sorted = [...list].sort((a, b) => at(a) - at(b));
      const repeats = sorted.filter((t, i) => {
        const prev = sorted[i - 1];
        const next = sorted[i + 1];
        return (prev && at(t) - at(prev) <= span) || (next && at(next) - at(t) <= span);
      });
      if (repeats.length < 2) return [];
      const last = repeats[repeats.length - 1];
      return [
        {
          key,
          serial: last.serial,
          projectId: last.projectId,
          clientId: last.clientId,
          system: last.system,
          tickets: repeats,
          firstAt: repeats[0].openedAt,
          lastAt: last.openedAt,
          warranty: last.warranty
        }
      ];
    })
    .sort((a, b) => b.tickets.length - a.tickets.length || b.lastAt.localeCompare(a.lastAt));
}
