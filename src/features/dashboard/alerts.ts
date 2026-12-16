import type { Invoice, Ticket } from '../../types/backoffice';
import type { InventoryItem, Project } from '../../types/operations';
import { collectableBalance } from '../../utils/finance';

export type AlertKind = 'overdueInvoice' | 'slaBreach' | 'delayedProject' | 'lowStock';
export type AlertSeverity = 'high' | 'medium' | 'low';

/**
 * DASH-08 operational alert: one source record that needs someone to act. The screen words the reason and the
 * suggested action from `kind` and these figures (dashboard.alerts.* in the locales), so both languages agree.
 */
export interface OperationalAlert {
  id: string;
  kind: AlertKind;
  severity: AlertSeverity;
  /** The source record's code (invoice, ticket, project) or SKU. */
  ref: string;
  /** Who acts on it: the PM, the assigned technician, or the role that owns the queue. */
  ownerId: string | null;
  /** When it was or is due (ISO). */
  due: string;
  /** Whole days past due (0 when due today). */
  days: number;
  /** The collectable balance of an invoice, or the units short of minimum stock; null otherwise. */
  amount: number | null;
  /** The source record. */
  link: string;
}

/** Who owns a queue when the record names no one: Accounts collects, the store reorders, Service dispatches. */
export interface AlertOwners {
  accounts: string;
  store: string;
  service: string;
}

export interface AlertSources {
  invoices: Pick<Invoice, 'id' | 'code' | 'status' | 'dueDate' | 'total' | 'paid' | 'retention' | 'writeOff'>[];
  tickets: Pick<Ticket, 'id' | 'code' | 'slaDue' | 'firstResponseAt' | 'techId'>[];
  projects: Pick<Project, 'id' | 'code' | 'pmId' | 'endDate' | 'status'>[];
  items: Pick<InventoryItem, 'id' | 'sku' | 'stock' | 'minStock'>[];
}

const DAY_MS = 86_400_000;
const RANK: Record<AlertSeverity, number> = { high: 0, medium: 1, low: 2 };
const enc = encodeURIComponent;
const totalStock = (i: Pick<InventoryItem, 'stock'>) => Object.values(i.stock).reduce((s, q) => s + q, 0);

/** Severity by days late: past `high` days is high, past `medium` days medium, otherwise low. */
const byDays = (days: number, high: number, medium: number): AlertSeverity =>
  days > high ? 'high' : days > medium ? 'medium' : 'low';

/**
 * DASH-08: overdue invoices (high past 60 days, medium past 30), tickets with no response after their SLA (high),
 * open projects past their planned end (high past 30 days, medium past 7) and items below minimum stock (high when
 * none is left). Most severe first, then the longest late.
 */
export function operationalAlerts(src: AlertSources, owners: AlertOwners, nowMs: number): OperationalAlert[] {
  const late = (iso: string) => Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / DAY_MS));
  const today = new Date(nowMs).toISOString();
  const rows: OperationalAlert[] = [
    ...src.invoices
      .filter((i) => i.status === 'overdue' && collectableBalance(i) > 0.004)
      .map((i): OperationalAlert => {
        const days = late(i.dueDate);
        return {
          id: `overdueInvoice:${i.id}`,
          kind: 'overdueInvoice',
          severity: byDays(days, 60, 30),
          ref: i.code,
          ownerId: owners.accounts,
          due: i.dueDate,
          days,
          amount: Math.round(collectableBalance(i) * 100) / 100,
          link: `/finance/invoices?open=${enc(i.id)}`
        };
      }),
    ...src.tickets
      .filter((x) => !x.firstResponseAt && new Date(x.slaDue).getTime() < nowMs)
      .map((x): OperationalAlert => ({
        id: `slaBreach:${x.id}`,
        kind: 'slaBreach',
        severity: 'high',
        ref: x.code,
        ownerId: x.techId ?? owners.service,
        due: x.slaDue,
        days: late(x.slaDue),
        amount: null,
        link: `/service/tickets?open=${enc(x.id)}`
      })),
    ...src.projects
      .filter((p) => p.status !== 'completed' && late(p.endDate) > 0)
      .map((p): OperationalAlert => {
        const days = late(p.endDate);
        return {
          id: `delayedProject:${p.id}`,
          kind: 'delayedProject',
          severity: byDays(days, 30, 7),
          ref: p.code,
          ownerId: p.pmId,
          due: p.endDate,
          days,
          amount: null,
          link: `/projects/${enc(p.id)}`
        };
      }),
    ...src.items
      .filter((i) => totalStock(i) < i.minStock)
      .map((i): OperationalAlert => ({
        id: `lowStock:${i.id}`,
        kind: 'lowStock',
        severity: totalStock(i) <= 0 ? 'high' : 'medium',
        ref: i.sku,
        ownerId: owners.store,
        due: today,
        days: 0,
        amount: i.minStock - totalStock(i),
        link: '/store/alerts'
      }))
  ];
  return rows.sort(
    (a, b) => RANK[a.severity] - RANK[b.severity] || b.days - a.days || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)
  );
}
