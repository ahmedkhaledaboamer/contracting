import { surveys } from '../data/chain';
import { devices, preventiveVisits, tickets } from '../data/finance';
import { inventory } from '../data/inventory';
import { purchaseOrders, stockSerials } from '../data/procurement';
import { projects, techTasks } from '../data/projects';
import { followUps } from '../data/salesRecords';
import type { MyDayItem, ScanResult } from '../features/workspace/myDay';
import { visibleEvents } from '../features/workspace/engine';
import { mayCall } from '../lib/accessPolicy';
import { roleOfUser } from '../lib/permissions';
import type { L, RoleId } from '../types/domain';
import { businessDay } from '../utils/periods';

/* UX-01 (backend Workspace/Services/MyDayService.php): one person's work, and the record behind a code. */

const AHEAD_DAYS = 7;
const DAY_MS = 86_400_000;
/** Who receives or chases deliveries. */
const RECEIVERS: RoleId[] = ['storekeeper', 'procurementOfficer', 'procurementManager'];

/** What is on the person's plate: late, today and over the next week, from the lists their role may read. */
export function myDay(actorId: string): MyDayItem[] {
  const role = roleOfUser(actorId);
  if (!role) return [];
  const may = (domain: string, operation: string) => mayCall(role, domain, operation, true);
  const lastDay = businessDay(Date.now() + AHEAD_DAYS * DAY_MS);
  const today = businessDay(Date.now());
  const items: MyDayItem[] = [];
  const add = (kind: MyDayItem['kind'], r: { id: string; code: string }, title: L, date: string | undefined) => {
    if (!date || businessDay(Date.parse(date)) > lastDay) return;
    items.push({ id: r.id, kind, code: r.code, title, date: new Date(date).toISOString() });
  };

  if (may('technical', 'listTasks'))
    for (const r of techTasks) if (r.assigneeId === actorId && r.status !== 'done') add('task', r, r.title, r.due);
  if (may('sales', 'listFollowUps'))
    for (const r of followUps)
      if (r.ownerId === actorId && r.status !== 'done') add('followUp', r, r.subject, r.dueDate);
  if (may('presales', 'listSurveys'))
    for (const r of surveys)
      if (r.engineerId === actorId && r.status !== 'completed') add('survey', r, r.title, r.scheduledAt);
  if (may('service', 'listPreventive'))
    for (const r of preventiveVisits)
      if (r.engineerId === actorId && r.status === 'scheduled')
        add('visit', r, { en: `Preventive visit ${r.code}`, ar: `زيارة وقائية ${r.code}` }, r.date);
  if (may('service', 'listTickets'))
    for (const r of tickets)
      if (r.techId === actorId && r.status !== 'resolved' && r.status !== 'closed')
        add('ticket', r, r.subject, r.slaDue);
  if (RECEIVERS.includes(role) && may('procurement', 'listPurchaseOrders'))
    for (const r of purchaseOrders)
      if (r.status === 'approved' && r.delivery !== 'delivered')
        add('delivery', r, { en: `Delivery of ${r.code}`, ar: `توريد ${r.code}` }, r.eta);
  for (const e of visibleEvents(actorId))
    if (e.date >= today && (e.createdBy === actorId || e.attendeeIds.includes(actorId)))
      add('event', e, { en: e.title, ar: e.title }, `${e.date}T${e.start ?? '00:00'}:00+04:00`);
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** The records a code names (an item's label, a device's serial, a document's number), of the lists the role may read. */
export function scan(input: string | undefined, actorId: string): ScanResult[] {
  const role = roleOfUser(actorId);
  const code = (input ?? '').split('|')[0].trim().toUpperCase();
  if (!role || !code || code.length > 60) return [];
  const may = (domain: string, operation: string) => mayCall(role, domain, operation, true);
  const is = (value: string) => value.toUpperCase() === code;
  const enc = encodeURIComponent;
  const found: ScanResult[] = [];

  if (may('store', 'listInventory')) {
    // STR-04: an item by its SKU or its own barcode; a unit by its serial number (the item, at that serial).
    for (const r of inventory)
      if (is(r.sku) || (r.barcode && is(r.barcode)))
        found.push({ kind: 'item', code: r.sku, title: r.name, to: `/store/inventory?open=${enc(r.id)}` });
    const units = [
      ...stockSerials.filter((s) => is(s.serial)),
      // Serials kept on the item from before units were recorded one by one.
      ...inventory.flatMap((r) =>
        r.serials
          .filter(is)
          .flatMap((serial) =>
            stockSerials.some((s) => s.itemId === r.id && s.serial === serial) ? [] : [{ itemId: r.id, serial }]
          )
      )
    ];
    for (const u of units) {
      const r = inventory.find((i) => i.id === u.itemId);
      if (r)
        found.push({
          kind: 'serial',
          code: u.serial,
          title: r.name,
          to: `/store/inventory?open=${enc(r.id)}&serial=${enc(u.serial)}`
        });
    }
  }
  if (may('service', 'listDevices'))
    for (const r of devices)
      if (is(r.serial))
        found.push({ kind: 'device', code: r.serial, title: r.name, to: `/service/warranty?open=${enc(r.serial)}` });
  // Sales sees only its own customers' records: a code tells it nothing here.
  const sales = ['salesManager', 'salesEngineer', 'marketingManager'].includes(role);
  if (!sales && may('service', 'listTickets')) {
    const assigned = role === 'technician' || role === 'technicalEngineer';
    for (const r of tickets)
      if (is(r.code) && (!assigned || r.techId === actorId))
        found.push({ kind: 'ticket', code: r.code, title: r.subject, to: `/service/tickets?open=${enc(r.id)}` });
  }
  if (!sales && role !== 'technician' && may('projects', 'list'))
    for (const r of projects)
      if (is(r.code) && (role !== 'projectManager' || r.pmId === actorId))
        found.push({ kind: 'project', code: r.code, title: { en: r.code, ar: r.code }, to: `/projects/${enc(r.id)}` });
  if ([...RECEIVERS, 'ceo', 'gm'].includes(role))
    for (const r of purchaseOrders)
      if (is(r.code))
        found.push({
          kind: 'order',
          code: r.code,
          title: { en: r.code, ar: r.code },
          to: `/procurement/orders?open=${enc(r.id)}`
        });
  return found;
}
