import type { BoqItem, L, SystemId } from '../../../types/domain';
import type { TicketPriority } from '../../../types/records';
import { linesOf } from '../../hr/payLines';
import {
  type Invoice,
  type PaymentMethod,
  type PayrollRun,
  type TicketKind,
  type VatTreatment,
  vatRateOf
} from '../../../types/backoffice';
import { invoices, bills, payrollRuns, payments } from '../../../data/finance';
import { contracts, projectHandoffs } from '../../../data/chain';
import { employees } from '../../../data/employees';
import { inventory } from '../../../data/inventory';
import { projects } from '../../../data/projects';
import { between, pickBy } from '../../../data/seed';
import { workflowCases } from '../../../data/workflows';
import { daysAgo } from '../../../lib/dates';
import { monthsBack, monthKey } from '../../../utils/finance';
import { localToday, termStartFor, addDaysTo } from '../../service/amcTerms';
import { notPast, setClock, DAY, STEP, plusDays, setSeeding } from './shared';
import { createInvoice, issueInvoice, createContractInvoice } from './invoices';
import { recordPayment, demoProof, verifyPayment } from './payments';
import { syncBills, requestBillPayment, decidePayment, executePayment, addPetty, decidePetty } from './payables';
import {
  projectDevices,
  createTicket,
  assignTicket,
  suggestTechnician,
  startVisit,
  closeTicket,
  confirmTicketClosure,
  rateTicket
} from './tickets';
import { createAmc, renewAmc, raiseDevices } from './amc';

/* ---------- seed ---------- */

function seedInvoices() {
  projects.forEach((p, pi) => {
    const wf = workflowCases.find((c) => c.id === p.caseId);
    const idx = wf ? wf.steps.findIndex((s) => s.status === 'active' || s.status === 'blocked') : 99;
    // A running project has its advance invoiced; its work is billed by payment certificates (Contracting), so the
    // installments after the advance stay open for them. Finished projects were billed installment by installment.
    const terms = p.status === 'completed' || p.status === 'handover' ? 3 : 1;
    const span = new Date(p.endDate).getTime() - new Date(p.startDate).getTime();
    for (let k = 0; k < terms; k++) {
      const issue = notPast(new Date(new Date(p.startDate).getTime() + span * [0.02, 0.5, 0.97][k]).toISOString());
      setClock(issue);
      const inv = createInvoice({ projectId: p.id, termIndex: k });
      const age = (Date.now() - new Date(issue).getTime()) / DAY;
      const roll = (pi * 3 + k) % 6;
      const unpaid = k === 0 && idx <= STEP.payment;
      if (!unpaid && age < 3 && roll % 2 === 0) continue;
      issueInvoice(inv);
      if (unpaid) continue;
      if ((age > 55 && roll !== 4) || k === 0 || roll === 1) pay(inv, inv.total, issue, pi + k);
      else if (roll === 2) pay(inv, Math.round(inv.total * 0.4), issue, pi + k);
    }
  });
  setClock(null);
  invoices
    .filter((i) => (i.status === 'sent' || i.status === 'partial') && i.dueDate < new Date().toISOString())
    .forEach((i) => {
      i.status = 'overdue';
    });
}

function pay(inv: Invoice, amount: number, issue: string, n: number, verify = true) {
  setClock(notPast(plusDays(issue, between(n * 7, 4, 28))));
  const reference = `TRX${inv.code.replace(/\D/g, '')}${between(n * 11, 100, 999)}`;
  const { payment } = recordPayment({
    invoiceId: inv.id,
    amount,
    method: pickBy(['bank', 'bank', 'cheque', 'cash'] as PaymentMethod[], n),
    reference,
    by: 'emp-13',
    proof: demoProof(reference)
  });
  if (verify) verifyPayment(payment.id, 'emp-2');
}

/**
 * First-installment invoices for contracts signed before the demo starts. Converted contracts whose project is
 * not registered yet have it paid and verified (they passed the gate); signed ones show every gate state.
 */
function seedContractInvoices() {
  contracts
    .filter((c) => c.status === 'signed' || c.status === 'converted')
    .forEach((c, i) => {
      const handoff = projectHandoffs.find((h) => h.contractCode === c.code);
      const registered = handoff && projects.some((p) => p.handoffId === handoff.id);
      if (registered) return;
      const issue = c.signedAt ?? c.createdAt;
      setClock(issue);
      const inv = createContractInvoice(c);
      issueInvoice(inv);
      if (c.status === 'converted' || i % 3 === 0) pay(inv, inv.total, issue, i);
      else if (i % 3 === 1) pay(inv, inv.total, issue, i, false);
    });
  setClock(null);
}

function seedBills() {
  syncBills();
  bills.forEach((b, i) => {
    const age = (Date.now() - new Date(b.issueDate).getTime()) / DAY;
    if (age > 40) {
      setClock(notPast(plusDays(b.issueDate, 30)));
      const reference = `SWIFT${1000 + i}`;
      const pay2 = requestBillPayment(b.id, b.amount, 'bank', reference, 'emp-13');
      decidePayment(pay2.id, true, 'emp-2');
      setClock(notPast(plusDays(b.issueDate, 31)));
      executePayment({ id: pay2.id, method: 'bank', reference, proof: demoProof(reference) }, 'emp-13');
    } else if (i % 5 === 3) {
      // Approved by the GM, waiting for Accounts to pay it.
      setClock(daysAgo(2));
      const pay2 = requestBillPayment(b.id, Math.round(b.amount / 2), 'bank', `SWIFT${1000 + i}`, 'emp-13');
      decidePayment(pay2.id, true, 'emp-2');
    } else if (i % 5 === 1) {
      setClock(daysAgo(1));
      requestBillPayment(b.id, Math.round(b.amount / 2), 'bank', `SWIFT${1000 + i}`, 'emp-13');
    }
    if (b.status === 'open' && b.dueDate < new Date().toISOString()) b.status = 'overdue';
  });
  setClock(null);
}

const pettySeeds: [L, L, number][] = [
  [{ en: 'Fuel', ar: 'وقود' }, { en: 'Site vehicle fuel', ar: 'وقود سيارة الموقع' }, 90],
  [{ en: 'Tools', ar: 'أدوات' }, { en: 'Fixings and site consumables', ar: 'مثبتات ومستهلكات الموقع' }, 65],
  [{ en: 'Transport', ar: 'انتقالات' }, { en: 'Taxi to client site', ar: 'تاكسي إلى موقع العميل' }, 25],
  [{ en: 'Hospitality', ar: 'ضيافة' }, { en: 'Client meeting lunch', ar: 'غداء اجتماع العميل' }, 155]
];

function seedPetty() {
  for (let i = 0; i < 16; i++) {
    const [category, description, amount] = pettySeeds[i % 4];
    setClock(daysAgo(between(i * 7, 1, 120)));
    const row = addPetty({
      employeeId: employees[(i * 3 + 16) % employees.length].id,
      projectId: projects[i % projects.length].id,
      category,
      description,
      amount: amount + i * 3
    });
    if (i % 4 !== 0) decidePetty(row.id, true);
  }
  setClock(null);
}

function seedPayroll() {
  monthsBack(4).forEach((m, i) => {
    const run: PayrollRun = {
      id: `run-${i}`,
      month: monthKey(m),
      status: i === 3 ? 'draft' : 'paid',
      paidAt: i === 3 ? undefined : plusDays(m, 27)
    };
    // A month already paid stays as it was paid.
    payrollRuns.unshift(i === 3 ? run : { ...run, lines: linesOf(run) });
  });
}

const ticketSubjects: [L, SystemId][] = [
  [{ en: 'Water seepage under the bathroom floor', ar: 'رشح مياه أسفل أرضية الحمام' }, 'plumbing'],
  [{ en: 'Hairline cracks in the living room wall', ar: 'تشققات شعرية في جدار الصالة' }, 'masonry'],
  [{ en: 'Roof leak after the rain', ar: 'تسرّب من السطح بعد الأمطار' }, 'waterproofing'],
  [{ en: 'Bedroom AC not cooling', ar: 'تكييف غرفة النوم لا يبرّد' }, 'hvac'],
  [{ en: 'Socket circuit tripping in the kitchen', ar: 'فصل متكرر في دائرة أفياش المطبخ' }, 'electrical'],
  [{ en: 'Paint peeling on the external wall', ar: 'تقشّر الدهان في الواجهة الخارجية' }, 'finishes'],
  [{ en: 'Aluminium sliding door hard to close', ar: 'باب الألمنيوم المنزلق صعب الإغلاق' }, 'joinery'],
  [{ en: 'Fire alarm panel showing a fault', ar: 'لوحة إنذار الحريق تُظهر عطلًا' }, 'fireSafety']
];

const MAINTENANCE_MANAGER = 'emp-47';
const CUSTOMER_SERVICE = 'emp-48';

function seedTickets() {
  const done = projects.filter((p) => p.status === 'completed');
  const priorities: TicketPriority[] = ['critical', 'high', 'medium', 'low', 'medium', 'high'];
  const kinds: TicketKind[] = ['ticket', 'ticket', 'complaint', 'ticket', 'request', 'ticket', 'request', 'complaint'];
  for (let i = 0; i < 38; i++) {
    const p = done[i % done.length];
    const [subject, system] = ticketSubjects[i % ticketSubjects.length];
    const hours = between(i * 13, 1, 500);
    setClock(new Date(Date.now() - hours * 3_600_000).toISOString());
    const installed = projectDevices(p.id);
    const t = createTicket({
      kind: kinds[i % kinds.length],
      clientId: p.clientId,
      projectId: p.id,
      system,
      subject,
      priority: priorities[i % priorities.length],
      serial: installed.length ? installed[i % installed.length].serial : undefined
    });
    const stage = i % 6;
    if (stage >= 1) {
      setClock(new Date(new Date(t.openedAt).getTime() + between(i, 1, 6) * 3_600_000).toISOString());
      assignTicket(t.id, suggestTechnician(system), MAINTENANCE_MANAGER);
    }
    if (stage >= 2) startVisit(t.id, t.techId ?? 'emp-16');
    if (stage >= 3) {
      const budget = new Date(t.slaDue).getTime() - new Date(t.openedAt).getTime();
      setClock(notPast(new Date(new Date(t.openedAt).getTime() + budget * (i % 7 === 3 ? 1.4 : 0.7)).toISOString()));
      closeTicket(t.id, t.techId ?? 'emp-16', { workDone: 'Checked on site and fixed.' });
      // Most resolved tickets were confirmed with the customer; a few still wait for Customer Service.
      if (stage === 3) continue;
      confirmTicketClosure(t.id, CUSTOMER_SERVICE, 'Customer confirmed the defect is fixed.');
      if (i % 4 !== 0) rateTicket(t.id, between(i * 3, 3, 5));
    }
  }
  setClock(null);
}

/**
 * Seeded AMCs reach every reminder: 30, 15 and 7 days left, expiring today and just expired, one renewed ahead of
 * its end (next term booked) and one renewed after it lapsed. The rest end months away.
 */
const amcScenarios: { left: number; months: number; renew?: 'ahead' | 'lapsed' }[] = [
  { left: 27, months: 12 },
  { left: 12, months: 6 },
  { left: 5, months: 12 },
  { left: -4, months: 12 },
  { left: 10, months: 12, renew: 'ahead' },
  { left: -40, months: 12, renew: 'lapsed' },
  { left: 0, months: 6 }
];

function seedAmc() {
  const reserved = workflowCases.filter((c) => c.steps[14].status === 'active').map((c) => c.id);
  const today = localToday();
  projects
    .filter((p) => p.status === 'completed' && !reserved.includes(p.caseId ?? ''))
    .forEach((p, i) => {
      // Other contracts started 2–10 months ago, whatever their length, so no AMC predates the opening balances.
      const months = [12, 24, 36][i % 3];
      const scenario = amcScenarios[i] ?? { left: between(i * 7, 60, 300) + Math.round((months - 12) * 30.4), months };
      const start = termStartFor(addDaysTo(today, scenario.left), scenario.months);
      setClock(notPast(`${start}T06:00:00.000Z`));
      const amc = createAmc({
        projectId: p.id,
        termMonths: scenario.months,
        visitsPerYear: [2, 4, 4, 6][i % 4],
        responseHours: [4, 8, 24][i % 3],
        partsIncluded: i % 2 === 0,
        value: Math.round((p.value * 0.06 * scenario.months) / 12),
        startDate: start
      });
      if (!scenario.renew) return;
      setClock(scenario.renew === 'lapsed' ? daysAgo(25) : null);
      renewAmc({ id: amc.id, termMonths: 24, value: Math.round(amc.value * 2.1) }, MAINTENANCE_MANAGER);
    });
  setClock(null);
  // Only installed equipment (AC units, fans, boards, water heaters…) is registered by serial number for its
  // warranty; bulk materials such as blocks, concrete or paint are covered by the project's defects liability period.
  projects
    .filter((p) => p.status === 'completed')
    .forEach((p) => raiseDevices({ ...p, boqItems: p.boqItems.filter(isEquipment) }));
}

/** A BOQ line for equipment the store tracks by serial number. */
const isEquipment = (line: BoqItem) =>
  inventory.some((i) => i.serialized && i.model.toLowerCase() === line.model.toLowerCase());

function seed() {
  setSeeding(true);
  seedInvoices();
  seedContractInvoices();
  seedBills();
  seedPetty();
  seedPayroll();
  seedAmc();
  seedTickets();
  invoices
    .filter((i) => i.kind === 'amc' && i.status === 'pendingApproval')
    .slice(2)
    // Paid through a real verified receipt, so Payments, the ledger and the invoice all agree.
    .forEach((i, n) => {
      issueInvoice(i, i.issueDate);
      pay(i, i.total, i.issueDate, n + 300);
    });
  setClock(null);
  seedVatTreatments();
  setSeeding(false);
}

/**
 * A few documents that are not standard-rated, so the VAT return shows every box: a zero-rated first supply of a
 * new residential building, an exempt supply and an out-of-scope recharge; on the purchase side an exempt and an
 * out-of-scope bill. Only documents with nothing paid or requested yet are changed.
 */
function seedVatTreatments() {
  const untouched = (i: Invoice) =>
    i.paid === 0 &&
    i.kind !== 'amc' &&
    i.kind !== 'service' &&
    i.status !== 'pendingApproval' &&
    !payments.some((p) => p.invoiceId === i.id);
  const sales: VatTreatment[] = ['zeroRated', 'exempt', 'outOfScope'];
  invoices
    .filter(untouched)
    .slice(0, sales.length)
    .forEach((inv, i) => {
      inv.vatTreatment = sales[i];
      inv.vatRate = vatRateOf(sales[i]);
      inv.vat = 0;
      inv.total = inv.net;
    });
  const purchases: VatTreatment[] = ['exempt', 'outOfScope'];
  bills
    .filter((b) => b.paid === 0 && !payments.some((p) => p.billId === b.id))
    .slice(0, purchases.length)
    .forEach((bill, i) => {
      bill.vatTreatment = purchases[i];
    });
}

seed();
