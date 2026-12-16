import type { AppNotification } from '../types/domain';
import { hoursAgo } from '../lib/dates';
import { leads, quotations } from './chain';
import { clientById } from './clients';
import { employeeById } from './employees';
import { invoices, payments, tickets } from './finance';
import { leaveRequests } from './hr';
import { inventory } from './inventory';
import { purchaseOrders, purchaseRequests } from './procurement';
import { projects } from './projects';

/*
 * The demo inbox: notifications that arrived before this session, each about a real seeded record and opening it.
 * Built once on first read, after the mock data is seeded (the record lists are filled at start-up), and then
 * shared with the scheduled checks (features/alerts/engine.ts), which add their alerts to the same list.
 */
const notifications: AppNotification[] = [];
let built = false;

const enc = encodeURIComponent;
const DAY = 86_400_000;
const total = (stock: Record<string, number>) => Object.values(stock).reduce((s, n) => s + n, 0);
const clientName = (id: string) => clientById[id]?.name ?? { en: id, ar: id };

type Seed = Omit<AppNotification, 'time' | 'read'> & { hours: number; read?: boolean };

function seeds(): Seed[] {
  const out: Seed[] = [];
  const add = (seed: Seed | undefined) => seed && out.push(seed);
  const now = Date.now();

  const quotation = quotations.find((q) => q.status === 'pendingApproval');
  add(
    quotation && {
      id: 'n-1',
      dept: 'management',
      type: 'approval',
      title: {
        en: `Quotation ${quotation.code} needs approval`,
        ar: `عرض السعر ${quotation.code} بانتظار الاعتماد`
      },
      body: clientName(quotation.clientId),
      link: `/approvals?quotation=${enc(quotation.code)}`,
      hours: 0.3
    }
  );

  const breached = tickets.find(
    (x) => x.status !== 'resolved' && x.status !== 'closed' && !x.firstResponseAt && new Date(x.slaDue).getTime() < now
  );
  add(
    breached && {
      id: 'n-2',
      dept: 'maintenance',
      type: 'sla',
      title: { en: `SLA breach on ${breached.code}`, ar: `تجاوز اتفاقية الخدمة للبلاغ ${breached.code}` },
      body: breached.subject,
      link: `/service/tickets?open=${enc(breached.id)}`,
      hours: 1.2
    }
  );

  const assigned = leads.find((l) => l.status === 'assigned');
  add(
    assigned && {
      id: 'n-3',
      dept: 'sales',
      type: 'lead',
      recipientId: assigned.ownerId,
      title: { en: `New lead assigned to you: ${assigned.code}`, ar: `تم تعيين عميل محتمل جديد لك: ${assigned.code}` },
      body: assigned.name,
      link: `/sales/leads?open=${enc(assigned.id)}`,
      hours: 2.5
    }
  );

  const low = inventory.find((i) => total(i.stock) < i.minStock);
  add(
    low && {
      id: 'n-4',
      dept: 'procurement',
      type: 'stock',
      title: { en: `Low stock: ${low.brand} ${low.model}`, ar: `مخزون منخفض: ${low.brand} ${low.model}` },
      body: {
        en: `${total(low.stock)} left · minimum is ${low.minStock}`,
        ar: `متبقي ${total(low.stock)} · الحد الأدنى ${low.minStock}`
      },
      link: `/store/alerts?open=${enc(low.id)}`,
      hours: 4
    }
  );

  const late = projects.find((p) => p.status !== 'completed' && p.health === 'delayed');
  add(
    late && {
      id: 'n-5',
      dept: 'projects',
      type: 'overdue',
      title: { en: `Project ${late.code} is behind schedule`, ar: `المشروع ${late.code} متأخر عن الجدول` },
      body: late.title,
      link: `/projects/${enc(late.id)}?tab=schedule`,
      hours: 6,
      read: true
    }
  );

  const received = payments.find((p) => p.direction === 'in' && p.status === 'verified');
  add(
    received && {
      id: 'n-6',
      dept: 'finance',
      type: 'payment',
      title: { en: `Payment received ${received.code}`, ar: `تم استلام الدفعة ${received.code}` },
      body: { en: `AED ${received.amount.toLocaleString('en')}`, ar: `${received.amount.toLocaleString('en')} د.إ` },
      link: `/finance/payments?open=${enc(received.id)}`,
      hours: 9,
      read: true
    }
  );

  purchaseRequests
    .filter((r) => r.status === 'pending')
    .slice(0, 2)
    .forEach((request, index) =>
      add({
        id: index === 0 ? 'n-10' : 'n-7',
        dept: 'procurement',
        type: 'approval',
        title: {
          en: `Purchase request ${request.code} awaiting approval`,
          ar: `طلب الشراء ${request.code} بانتظار الاعتماد`
        },
        body: {
          en: `AED ${Math.round(request.value).toLocaleString('en')}`,
          ar: `${Math.round(request.value).toLocaleString('en')} د.إ`
        },
        link: `/procurement/requests?open=${enc(request.id)}`,
        hours: index === 0 ? 0.6 : 20,
        read: index > 0
      })
    );

  const overdue = invoices.find((i) => i.status === 'overdue');
  add(
    overdue && {
      id: 'n-8',
      dept: 'finance',
      type: 'overdue',
      title: {
        en: `Invoice ${overdue.code} overdue ${Math.max(1, Math.floor((now - new Date(overdue.dueDate).getTime()) / DAY))} days`,
        ar: `الفاتورة ${overdue.code} متأخرة ${Math.max(1, Math.floor((now - new Date(overdue.dueDate).getTime()) / DAY))} يوم`
      },
      body: clientName(overdue.clientId),
      link: `/finance/invoices?open=${enc(overdue.id)}`,
      hours: 30,
      read: true
    }
  );

  const leave = leaveRequests.find((l) => l.status === 'pending');
  const person = leave && employeeById[leave.employeeId]?.name;
  add(
    leave && {
      id: 'n-9',
      dept: 'hr',
      type: 'approval',
      title: {
        en: `Leave request from ${person?.en ?? leave.employeeId}`,
        ar: `طلب إجازة من ${person?.ar ?? leave.employeeId}`
      },
      body: { en: `${leave.code} · ${leave.days} days`, ar: `${leave.code} · ${leave.days} يوم` },
      link: `/hr/leave?open=${enc(leave.id)}`,
      hours: 44,
      read: true
    }
  );

  const delivered = purchaseOrders.find((po) => po.delivery === 'delivered');
  add(
    delivered && {
      id: 'n-11',
      dept: 'procurement',
      type: 'stock',
      title: { en: `Delivery received for ${delivered.code}`, ar: `تم استلام توريد أمر الشراء ${delivered.code}` },
      body: { en: 'Ready to allocate to the project', ar: 'جاهز للتخصيص للمشروع' },
      link: `/procurement/orders?open=${enc(delivered.id)}`,
      hours: 3
    }
  );

  const toConfirm = tickets.find((x) => x.status === 'resolved');
  add(
    toConfirm && {
      id: 'n-12',
      dept: 'maintenance',
      type: 'sla',
      title: {
        en: `${toConfirm.code} resolved: confirm with the customer`,
        ar: `تم حل ${toConfirm.code}: أكّد مع العميل`
      },
      body: toConfirm.subject,
      link: `/service/tickets?open=${enc(toConfirm.id)}`,
      hours: 5
    }
  );

  return out;
}

/** The demo inbox, built from the seeded records on first use. */
export function seededNotifications(): AppNotification[] {
  if (!built) {
    built = true;
    notifications.push(
      ...seeds().map(({ hours, read, ...item }) => ({ ...item, time: hoursAgo(hours), read: read ?? false }))
    );
  }
  return notifications;
}
