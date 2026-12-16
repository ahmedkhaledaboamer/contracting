import type { CalendarEntry } from '../../types/records';
import { clientById } from '../../data/clients';
import { contracts, surveys } from '../../data/chain';
import { contentPosts } from '../../data/marketing';
import { preventiveVisits } from '../../data/finance';
import { followUps } from '../../data/salesRecords';
import { eventEntries } from './engine';

const name = (id: string) => clientById[id].name;

/** Dates from the live records, so nothing is entered twice, plus the staff events the viewer sees. */
export function buildCalendar(viewerId?: string): CalendarEntry[] {
  return [
    ...(viewerId ? eventEntries(viewerId) : []),
    ...surveys
      .filter((s) => s.scheduledAt && s.status !== 'completed')
      .map((s): CalendarEntry => ({
        id: s.id,
        date: s.scheduledAt as string,
        title: name(s.clientId),
        code: s.code,
        kind: 'survey',
        dept: 'presales',
        clientId: s.clientId,
        ownerId: s.ownerId,
        to: '/presales/surveys',
        search: { open: s.id }
      })),
    ...followUps
      .filter((x) => x.status !== 'done')
      .map((x): CalendarEntry => ({
        id: x.id,
        date: x.dueDate,
        title: name(x.clientId),
        code: x.code,
        kind: 'followUp',
        dept: 'sales',
        clientId: x.clientId,
        ownerId: x.ownerId,
        to: '/sales/follow-ups',
        search: { open: x.id }
      })),
    ...contracts
      .filter((c) => c.signedAt)
      .map((c): CalendarEntry => ({
        id: c.id,
        date: c.signedAt as string,
        allDay: true,
        title: name(c.clientId),
        code: c.code,
        kind: 'contract',
        dept: 'sales',
        clientId: c.clientId,
        ownerId: c.ownerId,
        to: '/sales/contracts',
        search: { open: c.id }
      })),
    ...preventiveVisits
      .filter((v) => v.status === 'scheduled')
      .map((v): CalendarEntry => ({
        id: v.id,
        date: v.date,
        allDay: true,
        title: name(v.clientId),
        code: v.code,
        kind: 'visit',
        dept: 'maintenance',
        clientId: v.clientId,
        to: '/service/preventive',
        search: { visit: v.id }
      })),
    ...contentPosts.map((p): CalendarEntry => ({
      id: p.id,
      date: p.publishAt,
      title: p.title,
      code: p.code,
      kind: 'content',
      dept: 'marketing',
      to: '/marketing/content',
      search: { open: p.id }
    }))
  ];
}
