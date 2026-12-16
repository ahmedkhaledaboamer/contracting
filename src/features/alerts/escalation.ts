import type { L, RoleId } from '../../types/domain';
import type { AppSettings } from '../../types/settings';
import { addBusinessHours, businessHoursBetween } from '../../utils/businessTime';

/*
 * ROL-05: a request waiting too long for its decision, and a ticket past its SLA (the backend's AlertService approvals()
 * and tickets()). Escalating tells someone; it never decides. A request is never escalated to the person who made it:
 * from the GM to the CEO when the GM asked, and to no one when both did. Waits count working hours only (Dubai time,
 * skipping nights, weekends and public holidays): a request raised at 16:30 with 2 hours set is due 09:30 the next
 * working day.
 */

/** Working hours and the public holidays (YYYY-MM-DD) the clocks skip. */
export interface WorkCalendar {
  hours: AppSettings['businessHours'];
  holidays: readonly string[];
}

export interface WaitingRequest {
  kind: 'invoice' | 'payment' | 'petty';
  id: string;
  code: string;
  /** Who asked for it. */
  makerId?: string;
  since: string;
  link: string;
}

export interface Escalation {
  key: string;
  recipientId: string;
  title: L;
  body: L;
  link: string;
}

const label: Record<WaitingRequest['kind'], L> = {
  invoice: { en: 'Invoice', ar: 'الفاتورة' },
  payment: { en: 'Supplier payment', ar: 'دفعة المورد' },
  petty: { en: 'Petty cash', ar: 'المصروف النثري' }
};

/** Who hears of a request waiting too long: the GM, or the CEO when the GM made it. */
export function escalationTarget(makerId: string | undefined, holder: (role: RoleId) => string): string | null {
  const target = [holder('gm'), holder('ceo')].find((id) => id && id !== makerId);
  return target ?? null;
}

export function approvalEscalations(
  waiting: WaitingRequest[],
  now: Date,
  afterHours: number,
  holder: (role: RoleId) => string,
  calendar: WorkCalendar
): Escalation[] {
  return waiting.flatMap((r) => {
    const due = Date.parse(addBusinessHours(r.since, afterHours, calendar.hours, calendar.holidays));
    const to = now.getTime() >= due ? escalationTarget(r.makerId, holder) : null;
    if (!to) return [];
    const hours = Math.floor(businessHoursBetween(r.since, now, calendar.hours, calendar.holidays));
    return [
      {
        key: `approval-${r.kind}-${r.id}-escalated`,
        recipientId: to,
        title: {
          en: `${label[r.kind].en} ${r.code} waits for a decision`,
          ar: `${label[r.kind].ar} ${r.code} بانتظار القرار`
        },
        body: {
          en: `Waiting ${hours} working hours. Escalated so it is decided; escalating approves nothing.`,
          ar: `بانتظار القرار منذ ${hours} ساعة عمل. صُعّد ليُتخذ القرار، والتصعيد لا يعني الاعتماد.`
        },
        link: r.link
      }
    ];
  });
}

/** A ticket past its SLA: the Maintenance Manager at once, the GM once it is late by the set working hours. */
export function ticketEscalations(
  tickets: { id: string; code: string; status: string; slaDue: string }[],
  now: Date,
  afterHours: number,
  holder: (role: RoleId) => string,
  calendar: WorkCalendar
): Escalation[] {
  return tickets
    .filter((t) => t.status !== 'resolved' && t.status !== 'closed' && new Date(t.slaDue) < now)
    .flatMap((t) => {
      const hours = Math.floor(businessHoursBetween(t.slaDue, now, calendar.hours, calendar.holidays));
      const item = (who: string, level: string) => ({
        key: `ticket-${t.id}-${t.slaDue}-${level}`,
        recipientId: who,
        title: { en: `Ticket ${t.code} is past its SLA`, ar: `البلاغ ${t.code} تجاوز مهلة الخدمة` },
        body: { en: `Late by ${hours} hours.`, ar: `متأخر ${hours} ساعة.` },
        link: `/service/tickets?open=${encodeURIComponent(t.id)}`
      });
      return [
        item(holder('maintenanceManager'), 'manager'),
        ...(hours >= afterHours ? [item(holder('gm'), 'gm')] : [])
      ].filter((e) => e.recipientId);
    });
}
