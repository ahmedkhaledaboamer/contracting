import type { Lead } from '../../types/records';

const DAY = 86_400_000;

/** Aging buckets for lead follow-ups: not yet due, then days overdue. */
export const agingBuckets = ['notDue', 'd1to3', 'd4to7', 'd8to14', 'd15plus'] as const;
export type AgingBucket = (typeof agingBuckets)[number];

/** Whole days a follow-up is past due (0 when due today or later). */
export function daysOverdue(due: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(due).getTime()) / DAY));
}

export function agingBucket(due: string, now: Date = new Date()): AgingBucket {
  const days = daysOverdue(due, now);
  if (days === 0) return 'notDue';
  if (days <= 3) return 'd1to3';
  if (days <= 7) return 'd4to7';
  if (days <= 14) return 'd8to14';
  return 'd15plus';
}

/** A lead still being worked: not converted to a client and not disqualified. */
export const isOpenLead = (lead: Pick<Lead, 'status'>) => lead.status === 'new' || lead.status === 'assigned';

/** The lead's next follow-up has passed. */
export const isLeadFollowUpOverdue = (lead: Pick<Lead, 'status' | 'nextFollowUp'>, now: Date = new Date()) =>
  isOpenLead(lead) && Boolean(lead.nextFollowUp) && daysOverdue(lead.nextFollowUp as string, now) > 0;

export interface AgingRow {
  ownerId: string;
  buckets: Record<AgingBucket, number>;
  /** Open leads with no follow-up date planned. */
  noDate: number;
  total: number;
}

/** Open leads per engineer, by how far their follow-up is overdue. Sorted by most overdue first. */
export function followUpAging(leads: Lead[], now: Date = new Date()): AgingRow[] {
  const rows = new Map<string, AgingRow>();
  leads.filter(isOpenLead).forEach((lead) => {
    const row =
      rows.get(lead.ownerId) ??
      ({
        ownerId: lead.ownerId,
        buckets: Object.fromEntries(agingBuckets.map((b) => [b, 0])) as Record<AgingBucket, number>,
        noDate: 0,
        total: 0
      } satisfies AgingRow);
    if (lead.nextFollowUp) row.buckets[agingBucket(lead.nextFollowUp, now)] += 1;
    else row.noDate += 1;
    row.total += 1;
    rows.set(lead.ownerId, row);
  });
  const overdue = (r: AgingRow) => r.total - r.buckets.notDue - r.noDate;
  return [...rows.values()].sort((a, b) => overdue(b) - overdue(a) || b.total - a.total);
}
