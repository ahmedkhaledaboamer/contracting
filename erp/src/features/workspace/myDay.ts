import type { L } from '../../types/domain';

export type MyDayKind = 'task' | 'followUp' | 'survey' | 'visit' | 'ticket' | 'delivery' | 'event';

/** One thing on a person's plate: late, today or within a week. */
export interface MyDayItem {
  id: string;
  kind: MyDayKind;
  code: string;
  title: L;
  /** ISO instant it is due. */
  date: string;
}

/** A record behind a scanned code. */
export interface ScanResult {
  kind: 'item' | 'serial' | 'device' | 'ticket' | 'project' | 'order';
  code: string;
  title: L;
  /** In-app page that opens it. */
  to: string;
}

/** Where an item opens: the first page the role may open. Field staff have no task or ticket list, only their field page. */
export function myDayLinks({ kind, id }: Pick<MyDayItem, 'kind' | 'id'>): string[] {
  const q = encodeURIComponent(id);
  switch (kind) {
    case 'task':
      return [`/technical/tasks?open=${q}`, '/technical/field'];
    case 'followUp':
      return [`/sales/follow-ups?open=${q}`];
    case 'survey':
      return [`/presales/surveys?open=${q}`];
    case 'visit':
      return [`/service/preventive?visit=${q}`, '/service/field'];
    case 'ticket':
      return [`/service/tickets?open=${q}`, '/service/field'];
    case 'delivery':
      return [`/procurement/orders?open=${q}`, '/procurement/deliveries'];
    case 'event':
      return [`/calendar?event=${q}`];
  }
}
