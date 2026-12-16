import type { CalendarEvent } from '../../types/records';
import type { CalendarEventInput } from './engine';
import type { MyDayItem, ScanResult } from './myDay';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  billKeys,
  calendarEventKeys,
  calendarKeys,
  invoiceKeys,
  leaveKeys,
  paymentKeys,
  pettyKeys,
  summaryKeys,
  workflowKeys
} from '../../lib/api/queryKeys';

const eventKeys = [calendarEventKeys.all, calendarKeys.all];

export const workspaceContract = {
  /** UX-01: what is on the caller's plate, late, today and over the next week, oldest first. */
  myDay: read<MyDayItem[]>('/my-day'),
  /** The records a scanned or typed code names, of the lists the caller may read. */
  scan: read<ScanResult[], { code: string }>('/scan'),
  /** Staff events the caller sees: their own, those they attend, and all of them for CEO / GM. */
  listEvents: read<CalendarEvent[]>('/calendar/events'),
  createEvent: write<CalendarEvent, CalendarEventInput>('POST', '/calendar/events', eventKeys),
  /** The creator, CEO or GM only. */
  updateEvent: write<CalendarEvent, { id: string } & CalendarEventInput>('PUT', '/calendar/events/:id', eventKeys),
  deleteEvent: write<null, { id: string }>('DELETE', '/calendar/events/:id', eventKeys),
  decideAdmin: write<
    null,
    { items: { kind: 'leave' | 'petty' | 'payment' | 'invoice'; id: string }[]; approve: boolean }
  >('POST', '/approvals/decisions', [
    leaveKeys.all,
    pettyKeys.all,
    paymentKeys.all,
    invoiceKeys.all,
    billKeys.all,
    workflowKeys.all,
    ...summaryKeys
  ])
};

export const workspaceRepository = createRepository(workspaceContract, apiClient, 'workspace');
