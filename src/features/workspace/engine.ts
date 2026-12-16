import type { CalendarEntry, CalendarEvent, CalendarEventType } from '../../types/records';
import { calendarEventTypes } from '../../types/records';
import { employees } from '../../data/employees';
import { roleOfUser } from '../../lib/permissions';
import { daysFromNow } from '../../lib/dates';
import { must, nextSerial } from '../engineUtils';
import { nextCode } from '../../data/settings';

/*
 * Staff calendar events (meetings, site meetings, reminders). Visibility: the creator, the attendees, CEO and GM.
 * Changes and deletion: the creator, CEO or GM. Every rule is checked here, so the API holds them for any screen.
 */

const EXEC_ROLES = new Set(['ceo', 'gm']);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isoDay = (iso: string) => iso.slice(0, 10);

export const calendarEvents: CalendarEvent[] = [
  {
    id: 'ev-1',
    code: nextCode('event'),
    title: 'Weekly management meeting',
    type: 'meeting',
    date: isoDay(daysFromNow(2)),
    start: '09:00',
    end: '10:00',
    location: 'Dubai HQ — board room',
    attendeeIds: ['emp-2', 'emp-3', 'emp-11', 'emp-12', 'emp-13'],
    createdBy: 'emp-1',
    createdAt: daysFromNow(-3)
  },
  {
    id: 'ev-2',
    code: nextCode('event'),
    title: 'Site coordination with the main contractor',
    type: 'siteMeeting',
    date: isoDay(daysFromNow(4)),
    start: '11:00',
    end: '12:30',
    location: 'Abu Dhabi — Saadiyat site office',
    attendeeIds: ['emp-11'],
    createdBy: 'emp-12',
    createdAt: daysFromNow(-1)
  }
];

export interface CalendarEventInput {
  title: string;
  type: CalendarEventType;
  date: string;
  start?: string;
  end?: string;
  location?: string;
  attendeeIds: string[];
  notes?: string;
}

const isExec = (actorId: string) => EXEC_ROLES.has(roleOfUser(actorId) ?? '');

/** The creator, CEO or GM may change or delete an event. */
const mayChangeEvent = (event: CalendarEvent, actorId: string) => event.createdBy === actorId || isExec(actorId);

/** The creator, the attendees, CEO and GM see an event. */
const seesEvent = (event: CalendarEvent, actorId: string) =>
  mayChangeEvent(event, actorId) || event.attendeeIds.includes(actorId);

function clean(input: CalendarEventInput): Omit<CalendarEventInput, 'type'> & { type: CalendarEventType } {
  const title = input.title?.trim().replace(/\s+/g, ' ') ?? '';
  if (title.length < 2 || title.length > 120) throw new Error('calendar.event.blocked.title');
  if (!calendarEventTypes.includes(input.type)) throw new Error('calendar.event.blocked.type');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '') || Number.isNaN(new Date(input.date).getTime()))
    throw new Error('calendar.event.blocked.date');
  const start = input.start?.trim() || undefined;
  const end = input.end?.trim() || undefined;
  if ((start && !TIME.test(start)) || (end && !TIME.test(end))) throw new Error('calendar.event.blocked.time');
  if (end && !start) throw new Error('calendar.event.blocked.time');
  if (start && end && end <= start) throw new Error('calendar.event.blocked.endBeforeStart');
  const location = input.location?.trim() || undefined;
  if (location && location.length > 200) throw new Error('calendar.event.blocked.location');
  const attendeeIds = [...new Set(input.attendeeIds ?? [])];
  if (attendeeIds.some((id) => !employees.some((e) => e.id === id))) throw new Error('calendar.event.blocked.attendee');
  return {
    title,
    type: input.type,
    date: input.date,
    start,
    end,
    location,
    attendeeIds,
    notes: input.notes?.trim() || undefined
  };
}

export function createCalendarEvent(input: CalendarEventInput, actorId: string): CalendarEvent {
  const n = nextSerial();
  const event: CalendarEvent = {
    ...clean(input),
    id: `ev-${n}`,
    code: nextCode('event'),
    createdBy: actorId,
    createdAt: new Date().toISOString()
  };
  calendarEvents.unshift(event);
  return event;
}

const eventOf = (id: string) =>
  must(
    calendarEvents.find((e) => e.id === id),
    'Event'
  );

export function updateCalendarEvent(id: string, input: CalendarEventInput, actorId: string): CalendarEvent {
  const event = eventOf(id);
  if (!mayChangeEvent(event, actorId)) throw new Error('calendar.event.blocked.notOwner');
  const changes = clean(input);
  // Fields left out of the input (an all-day event has no times) are cleared, not kept.
  Object.assign(event, { start: undefined, end: undefined, location: undefined, notes: undefined }, changes);
  return event;
}

export function deleteCalendarEvent(id: string, actorId: string): null {
  const event = eventOf(id);
  if (!mayChangeEvent(event, actorId)) throw new Error('calendar.event.blocked.notOwner');
  calendarEvents.splice(calendarEvents.indexOf(event), 1);
  return null;
}

export const visibleEvents = (actorId: string) => calendarEvents.filter((e) => seesEvent(e, actorId));

/** Calendar entries for the events the actor sees. Timed events carry their end; all-day ones a date only. */
export function eventEntries(actorId: string): CalendarEntry[] {
  return visibleEvents(actorId).map((e) => ({
    id: e.id,
    date: e.start ? new Date(`${e.date}T${e.start}:00`).toISOString() : e.date,
    end: e.start && e.end ? new Date(`${e.date}T${e.end}:00`).toISOString() : undefined,
    allDay: !e.start,
    title: { en: e.title, ar: e.title },
    code: e.code,
    kind: 'event',
    dept: employees.find((emp) => emp.id === e.createdBy)?.dept ?? 'management',
    ownerId: e.createdBy,
    to: '/calendar',
    search: { event: e.id }
  }));
}
