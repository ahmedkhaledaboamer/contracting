import { materialRequests, purchaseRequests } from '../data/procurement';
import type { Contract, Lead, ProjectHandoff, Quotation } from '../types/records';
import type { BoqDocument } from '../data/boq';
import type { DeviceRecord, Invoice, Payment, Ticket } from '../types/backoffice';
import type {
  Allocation,
  DelayRecord,
  LaborCostEntry,
  Project,
  PurchaseOrder,
  MaterialRequest,
  Supplier,
  TechTask
} from '../types/operations';
import type { Client, Deal, L } from '../types/domain';
import { campaignById, campaigns } from '../data/campaigns';
import { campaignRecords } from '../data/marketing';
import { leads } from '../data/chain';
import { deals } from '../data/deals';
import { clientById } from '../data/clients';
import { devices, invoices } from '../data/finance';
import { inventory } from '../data/inventory';
import { checklists } from '../data/projects';
import { workflowCases } from '../data/workflows';
import { appSettings, holidayDates, withCodes, type SequenceId } from '../data/settings';
import { daysAgo, daysFromNow } from '../lib/dates';
import { store } from '../store';
import { markRead } from '../store/notificationsSlice';
import { must } from '../features/engineUtils';
import { applyDeviceWarranty } from '../features/service/warranty';
import { addBusinessHours, isWorkingDay } from '../utils/businessTime';
import {
  addSurveyAttachment,
  approveBoq,
  approveQuotation,
  assignLead,
  captureLead,
  completeSurvey,
  convertLead,
  convertToProject,
  generateQuotation,
  logVerbalAcceptance,
  reviewPaymentSchedule,
  scheduleSurvey,
  submitBoq,
  submitQuotation
} from '../features/handoff/engine';
import {
  addSupplier,
  awardRfq,
  collectQuotes,
  completeOperationsStep,
  createMaterialRequest,
  decideMaterialRequest,
  issueRequest,
  createRfq,
  createTask,
  decidePurchaseOrder,
  decidePurchaseRequest,
  decideMaterialApproval,
  decideTeam,
  submitBaseline,
  reviewBaseline,
  allocateToProject,
  moveTask,
  receiveStock,
  recordLaborCost,
  registerProject,
  reviewProgress,
  reviewQc,
  setAreaProgress,
  setCheckItem,
  setDelayRecord,
  setProjectStatus
} from '../features/operations/engine';
import {
  assignTicket,
  closeTicket,
  confirmTicketClosure,
  createInvoice,
  createTicket,
  decideInvoice,
  decidePetty,
  addPetty,
  demoProof,
  recordPayment,
  requestTaxInvoice,
  startVisit,
  suggestTechnician,
  updateInvoice,
  verifyPayment
} from '../features/backoffice/engine';
import {
  completeSigningByToken,
  sendHandoverLink,
  sendPaymentLink,
  sendSigningLink,
  signHandoverByToken,
  signPageByToken
} from '../features/portal/engine';

/**
 * The connected case study of the proposal (sections 26–33): one client followed from an Instagram lead to a
 * completed, handed-over project and its first service ticket. Every step goes through the same engine functions
 * the screens call, so every figure and status is produced by the real rules (BOQ approval, the project gate,
 * payment verification, mandatory tests and QC approval, the customer's handover signature). The proposal's record
 * codes (CUS-001, OP-2026-001, PO-018…) are kept free in every sequence (`caseStudyCodes` in src/data/settings.ts), and
 * each step is issued its code as it creates the record (`withCodes`), so every reference already carries it.
 *
 * Dates: the proposal's dates are illustrative (project 16 Nov → 14 Dec 2026). The whole story is shifted into the
 * past, keeping its intervals, so nothing lies in the future and the dashboards stay coherent: the project started
 * 36 days ago (day 0 = "16 Nov") and was handed over 8 days ago (day 28 = "14 Dec"). Each step runs on the story
 * clock (`at`), so the engines stamp it with the date it happened.
 *
 * The job is a plumbing and electrical upgrade of a G+1 villa in Dubai Hills (a fit-out and renovation project).
 * BOQ-001 v1: 8 water heaters @350 + 12 basin mixers @250 + 2 booster pumps @1,600 + 1 distribution board @2,200 =
 * materials 11,200; labor 4,500 + other 800 = 5,300; estimated cost 16,500. Mark-ups of 51/52/53/53% on materials and 50% on
 * services price it at exactly AED 25,000 net (QT-001), VAT 5% = 1,250, total 26,250: gross profit 8,500 (34%).
 * Installments 40/40/20% of the total = 10,500 / 10,500 / 5,250, all collected.
 *
 * Costs match the estimate exactly, and every line traces to its record: materials 11,200 (5 water heaters issued
 * from stock on ISS-010 for MR-005, 3 water heaters on PO-018, the mixers, pumps and board from stock on MR-004),
 * direct labour 4,500 (three labour cost records) and other 800 (three approved petty-cash expenses). Budget
 * baseline 16,500, frozen at registration.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** Day 0 of the story (project start, "16 Nov 2026") is this many days before today. */
const START_AGO = 36;
/** MKT-004 brought in 18 leads, 7 of which became opportunities (converted, surveyed). */
const CAMPAIGN_LEADS = 18;
const CAMPAIGN_OPPORTUNITIES = 7;

const PEOPLE = {
  salesManager: 'emp-3',
  salesEngineer: 'emp-4',
  presales: 'emp-10',
  technicalManager: 'emp-11',
  projectManager: 'emp-12',
  accountant: 'emp-13',
  procurementOfficer: 'emp-14',
  storeKeeper: 'emp-43',
  procurementManager: 'emp-46',
  maintenanceManager: 'emp-47',
  customerService: 'emp-48',
  gm: 'emp-2'
};

export interface CaseStudy {
  client: Client;
  deal: Deal;
  lead: Lead;
  boq: BoqDocument;
  quotation: Quotation;
  contract: Contract;
  advanceInvoice: Invoice;
  /** The first installment's payment (PAY-001). */
  payment: Payment;
  /** Advance, second and final installment invoices. */
  installments: Invoice[];
  /** PAY-001, PAY-002, PAY-003. */
  payments: Payment[];
  handoff: ProjectHandoff;
  project: Project;
  supplier: Supplier;
  materialRequest: MaterialRequest;
  /** ISS-010: the 5 water heaters issued from the Dubai store on MR-005. */
  stockIssue: Allocation;
  purchaseOrder: PurchaseOrder;
  delayedTask: TechTask;
  delayRecord: DelayRecord;
  /** The 8 installed water heaters (installed equipment), under warranty from the handover date. */
  heaters: DeviceRecord[];
  ticket: Ticket;
}

/**
 * Runs `step` with the clock set to `iso`: `Date.now()` and `new Date()` return that moment, so every timestamp the
 * engines write (events, approvals, payments, history) carries the date the step happened in the story.
 */
function at<T>(iso: string, step: () => T): T {
  const RealDate = globalThis.Date;
  const fixed = RealDate.parse(iso);
  class StoryDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(fixed);
      else super(...(args as [string | number]));
    }
    static now() {
      return fixed;
    }
  }
  globalThis.Date = StoryDate as DateConstructor;
  try {
    return step();
  } finally {
    globalThis.Date = RealDate;
  }
}

let seeded: CaseStudy | undefined;

/** Seeds the case study once; later calls return the same records. */
export function seedCaseStudy(): CaseStudy {
  if (seeded) return seeded;
  /** Runs `step` so that the record it creates in sequence `id` gets the proposal's `code`. */
  const issue = <T>(id: SequenceId, code: string, step: () => T, record: (result: T) => { code: string }): T => {
    const result = withCodes({ [id]: code }, step);
    if (record(result).code !== code) throw new Error(`Case study: expected ${code}, got ${record(result).code}`);
    return result;
  };
  const before = new Set(store.getState().notifications.items.map((n) => n.id));

  const start = new Date(daysAgo(START_AGO));
  start.setUTCHours(0, 0, 0, 0);
  /** Story day `n` (0 = project start) at `hour` o'clock UAE time (UTC+4). */
  const day = (n: number, hour = 10) => new Date(start.getTime() + n * DAY + (hour - 4) * HOUR).toISOString();
  const ymd = (n: number) => day(n).slice(0, 10);

  /* ---------- Marketing: Instagram campaign MKT-004 ---------- */
  if (!campaignById['MKT-004']) {
    const campaign = {
      id: 'MKT-004',
      name: { en: 'Instagram – Dubai Villa Renovations', ar: 'إنستجرام – تجديد الفلل في دبي' },
      channel: { en: 'Social', ar: 'تواصل اجتماعي' }
    };
    campaigns.push(campaign);
    campaignById[campaign.id] = campaign;
    campaignRecords.push({
      id: campaign.id,
      status: 'active',
      budget: 5_000,
      spent: 3_250,
      impressions: 36_000,
      clicks: 1_400,
      metricsSource: 'manual',
      startDate: day(-30),
      endDate: daysFromNow(20)
    });
  }

  /* ---------- Sales: lead → client CUS-001 → opportunity OP-2026-001 ---------- */
  // The Sales Engineer enters the lead into the Sales Manager's queue; the Sales Manager assigns it back to them.
  const { deal, lead } = at(day(-8), () =>
    withCodes({ customer: 'CUS-001', opportunity: 'OP-2026-001' }, () =>
      captureLead(
        {
          name: 'Ahmed Salem',
          contact: 'Ahmed Salem',
          phone: '+971 50 214 7781',
          email: 'ahmed.salem@example.com',
          cityId: 'dubai',
          campaignId: 'MKT-004',
          systems: ['plumbing', 'electrical'],
          projectType: 'fitout',
          value: 25_000,
          ownerId: PEOPLE.salesManager,
          nextFollowUp: day(-4)
        },
        PEOPLE.salesEngineer
      )
    )
  );
  at(day(-8, 11), () => assignLead(lead.id, PEOPLE.salesEngineer, PEOPLE.salesManager));
  const client = clientById[deal.clientId];
  const name = { en: 'Ahmed Salem', ar: 'أحمد سالم' };
  client.name = name;
  client.contacts[0].name = name;
  deal.title = { en: 'Villa MEP Upgrade – Dubai Hills', ar: 'تحديث الأعمال الكهروميكانيكية – فيلا دبي هيلز' };
  Object.assign(lead, { name, contact: name });

  /* ---------- Pre-Sales: survey SV-001 ("12 Nov", photos + technical notes) → BOQ-001 v1 ---------- */
  const { survey } = at(day(-7), () =>
    issue(
      'survey',
      'SV-001',
      () => convertLead(lead.id),
      (r) => r.survey
    )
  );
  survey.title = deal.title;
  survey.siteAddress = 'Villa 27, Street 4, Dubai Hills Estate, Dubai';
  at(day(-6), () => scheduleSurvey(survey.id, day(-4), PEOPLE.presales));
  const photo = (label: string) =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#ddd"/><text x="16" y="104" font-size="16">${label}</text></svg>`
    )}`;
  at(day(-4, 12), () =>
    ['Master bathroom', 'Ground-floor pump room'].forEach((label) =>
      addSurveyAttachment(
        survey.id,
        { name: `SV-001 ${label}.svg`, type: 'image/svg+xml', size: 512, url: photo(label) },
        PEOPLE.presales
      )
    )
  );
  const { boq } = at(day(-4, 15), () =>
    issue(
      'boq',
      'BOQ-001',
      () =>
        completeSurvey(survey.id, {
          floors: 2,
          areaSqm: 420,
          points: { plumbing: 22, electrical: 1 },
          notes:
            'G+1 villa, 6 bathrooms, kitchen and laundry: replace 8 water heaters and 12 basin mixers. Low water ' +
            'pressure upstairs: twin booster pumps in the ground-floor pump room. Main DB undersized: replace.'
        }),
      (r) => r.boq
    )
  );
  const item = (
    n: number,
    en: string,
    ar: string,
    brand: string,
    model: string,
    qty: number,
    unitCost: number,
    margin: number
  ) => ({
    id: `cs-li-${n}`,
    system: n === 4 ? ('electrical' as const) : ('plumbing' as const),
    name: { en, ar },
    brand,
    model,
    qty,
    unitCost,
    margin
  });
  Object.assign(boq, {
    version: 1,
    history: [],
    title: deal.title,
    discount: 0,
    serviceMargin: 50,
    vat: 5,
    costs: { labor: 4_500, programming: 0, other: 800 },
    items: [
      item(1, 'Electric water heater 50 L', 'سخان مياه كهربائي 50 لتر', 'Ferroli', 'CALYPSO-50V', 8, 350, 51),
      item(2, 'Single-lever basin mixer', 'خلاط مغسلة بذراع واحد', 'Grohe', 'EUROSMART-23324', 12, 250, 52),
      item(3, 'Booster pump 1 HP', 'مضخة رفع ضغط 1 حصان', 'Grundfos', 'CM3-5', 2, 1_600, 53),
      item(
        4,
        'Distribution board 24-way TPN',
        'لوحة توزيع 24 خط ثلاثية الأطوار',
        'ABB',
        'MISTRAL65-24TPN',
        1,
        2_200,
        53
      )
    ]
  });
  at(day(-3, 9), () => submitBoq(boq.code));
  at(day(-3, 11), () => approveBoq(boq.code, PEOPLE.technicalManager));

  /* ---------- Quotation QT-001 → Accounts review → GM approval → contract CTR-001 ---------- */
  const quotation = at(day(-3, 13), () =>
    issue(
      'quotation',
      'QT-001',
      () => generateQuotation(boq.code),
      (r) => r
    )
  );
  at(day(-3, 14), () => submitQuotation(quotation.id, PEOPLE.salesEngineer));
  at(day(-3, 16), () => reviewPaymentSchedule(quotation.id, PEOPLE.accountant, true));
  const { contract } = at(day(-2, 10), () =>
    issue(
      'contract',
      'CTR-001',
      () => approveQuotation(quotation.id, PEOPLE.gm, 'Within the margin target.'),
      (r) => r.contract
    )
  );
  // The contract keeps the quotation's 40/40/20 schedule as approved (same installment names on both).

  /* ---------- Verbal acceptance, one SMS signing link, every page signed, payment link ---------- */
  at(day(-2, 12), () =>
    logVerbalAcceptance(contract.id, PEOPLE.salesEngineer, 'Accepted by phone; signing link to follow.')
  );
  const signToken = at(day(-2, 13), () =>
    sendSigningLink(contract.id, PEOPLE.salesEngineer, { otp: false }).path.split('/').pop()
  );
  at(day(-1, 19), () => {
    contract.pages.forEach((p) =>
      signPageByToken({ token: signToken ?? '', pageId: p.id, signerName: 'Ahmed Salem', method: 'typed' })
    );
    completeSigningByToken({ token: signToken ?? '' });
  });
  at(day(-1, 20), () => sendPaymentLink(contract.id, PEOPLE.salesEngineer));
  const advanceInvoice = must(
    invoices.find((i) => i.contractId === contract.id),
    'Advance invoice'
  );

  /* ---------- First installment PAY-001 10,500 verified on day 0 ("16 Nov") ---------- */
  const pay = (invoice: Invoice, n: number, reference: string, code: string, hour = 10) => {
    const { payment } = at(day(n, hour), () =>
      issue(
        'payment',
        code,
        () =>
          recordPayment({
            invoiceId: invoice.id,
            amount: invoice.total - invoice.paid,
            method: 'bank',
            reference,
            by: PEOPLE.accountant,
            idempotencyKey: `case-study-${code}`,
            proof: demoProof(reference)
          }),
        (r) => r.payment
      )
    );
    at(day(n, hour + 2), () => verifyPayment(payment.id, PEOPLE.gm));
    return payment;
  };
  const firstPayment = pay(advanceInvoice, 0, 'ENBD-77120431', 'PAY-001');
  // FIN-01: the proforma is paid, so Accounts issues its tax invoice and the GM approves it.
  at(day(0, 12), () => {
    requestTaxInvoice(advanceInvoice.id, PEOPLE.accountant);
    decideInvoice(advanceInvoice.id, true, PEOPLE.gm);
  });

  /* ---------- Project PRJ-2026-001: created once, start day 0, target day 28 ("14 Dec") ---------- */
  const handoff = at(day(0, 13), () =>
    issue(
      'project',
      'PRJ-2026-001',
      () => convertToProject(contract.id),
      (r) => r
    )
  );
  const project = at(day(0, 14), () =>
    registerProject({
      handoffId: handoff.id,
      title: deal.title,
      pmId: PEOPLE.projectManager,
      engineerId: PEOPLE.technicalManager,
      supervisorId: 'emp-24',
      technicianIds: ['emp-25', 'emp-28'],
      consultantId: handoff.consultantId,
      contractorId: handoff.contractorId,
      startDate: day(0, 8),
      endDate: day(28, 17),
      // Budget straight from BOQ-001, frozen as the baseline (16,500), so the forecast margin is the agreed 34%.
      budget: { material: 11_200, labor: 4_500, subcontract: 0, other: 800 }
    })
  );
  // The PM proposed the team at registration; the Technical Manager approves the technical assignment.
  at(day(0, 15), () => decideTeam(project.id, true, PEOPLE.technicalManager));
  // PRJ-02: the PM submits the baseline and the Technical Manager approves it before work and material.
  at(day(0, 15), () => submitBaseline(project.id, PEOPLE.projectManager));
  at(day(0, 15), () => reviewBaseline(project.id, true, PEOPLE.technicalManager, 'Baseline agreed'));
  at(day(0, 16), () => setProjectStatus(project.id, 'execution', PEOPLE.projectManager));

  /* ---------- MR-004: basin mixers, booster pumps and the distribution board, all issued from the Dubai store ---------- */
  const fromStock: [string, string, string, number, number][] = [
    ['inv-hh-sw-02', 'EUROSMART-23324', 'خلاط مغسلة بذراع واحد', 250, 12],
    ['inv-hh-ctl-10', 'CM3-5', 'مضخة رفع ضغط 1 حصان', 1_600, 2],
    ['inv-hh-net-kit', 'MISTRAL65-24TPN', 'لوحة توزيع 24 خط ثلاثية الأطوار', 2_200, 1]
  ];
  fromStock.forEach(([id, model, ar, unitCost, qty], i) => {
    if (inventory.some((x) => x.model === model)) return;
    const line = boq.items[i + 1];
    inventory.push({
      id,
      sku: model,
      system: line.system,
      name: { en: line.name.en, ar },
      brand: line.brand,
      model,
      unitCost,
      minStock: 1,
      stock: { 'wh-dubai': qty + 4, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
      serialized: false,
      serials: [],
      lastMovement: day(-20)
    });
  });
  at(day(0, 16), () =>
    issue(
      'materialRequest',
      'MR-004',
      () =>
        createMaterialRequest({
          projectId: project.id,
          requestedBy: PEOPLE.technicalManager,
          neededBy: day(2),
          lines: boq.items.slice(1).map((l, i) => ({ ...l, id: `cs-ml-s${i + 1}` }))
        }),
      (r) => r.mr
    )
  );
  const fromStore = materialRequests.find((m) => m.code === 'MR-004' && m.projectId === project.id);
  if (fromStore?.status === 'pending') {
    at(day(0, 16), () => decideMaterialRequest(fromStore.id, true, PEOPLE.projectManager));
    at(day(0, 16), () => issueRequest(fromStore.id, PEOPLE.storeKeeper));
  }

  /* ---------- MR-005: 8 water heaters needed, 5 issued from stock (ISS-010), 3 bought on PO-018 from SUP-06 ---------- */
  const sku = 'CALYPSO-50V';
  if (!inventory.some((i) => i.sku === sku)) {
    inventory.push({
      id: 'inv-hh-sns-01',
      sku,
      system: 'plumbing',
      name: { en: 'Electric water heater 50 L', ar: 'سخان مياه كهربائي 50 لتر' },
      brand: 'Ferroli',
      model: sku,
      unitCost: 350,
      minStock: 6,
      stock: { 'wh-dubai': 5, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
      serialized: false,
      serials: [],
      lastMovement: day(-20)
    });
  }
  const supplier = at(day(-30), () =>
    issue(
      'supplier',
      'SUP-06',
      () =>
        addSupplier({
          name: { en: 'Aqua Gulf Sanitary Trading LLC', ar: 'أكوا الخليج لتجارة الأدوات الصحية ذ.م.م' },
          categories: ['plumbing', 'electrical'],
          leadDays: 3,
          paymentTerms: { en: '30 days', ar: '30 يوماً' },
          contact: { en: 'Rashid Al-Mansoori', ar: 'راشد المنصوري' },
          phone: '+971 4 338 2210',
          email: 'sales@aquagulf.example.com',
          country: 'AE'
        }),
      (r) => r
    )
  );
  // Approved long before it is first ordered from (PRE-04).
  supplier.status = 'active';
  const { mr: materialRequest } = at(day(0, 16), () =>
    withCodes({ materialRequest: 'MR-005' }, () =>
      createMaterialRequest({
        projectId: project.id,
        requestedBy: PEOPLE.technicalManager,
        neededBy: day(3),
        lines: [{ ...boq.items[0], id: 'cs-ml-1' }]
      })
    )
  );
  // The PM approves: the Dubai store sets aside 5 of the 8 water heaters, the other 3 are bought. The store then issues the 5.
  at(day(0, 16), () => decideMaterialRequest(materialRequest.id, true, PEOPLE.projectManager));
  const pr = purchaseRequests.find((r) => r.mrId === materialRequest.id);
  const { allocation } = at(day(0, 17), () =>
    withCodes({ stockIssue: 'ISS-010' }, () => issueRequest(materialRequest.id, PEOPLE.storeKeeper))
  );
  if (!pr || allocation.code !== 'ISS-010' || materialRequest.code !== 'MR-005')
    throw new Error('Case study: MR-005 must issue 5 water heaters on ISS-010 and buy the other 3');
  at(day(1, 9), () => decidePurchaseRequest(pr.id, PEOPLE.procurementManager, true));
  const rfq = at(day(1, 10), () => createRfq(pr.id, [supplier.id], day(1, 15)));
  at(day(1, 15), () => collectQuotes(rfq.id));
  const purchaseOrder = at(day(1, 16), () =>
    issue(
      'purchaseOrder',
      'PO-018',
      () => awardRfq(rfq.id, supplier.id, PEOPLE.procurementOfficer),
      (r) => r
    )
  );
  // Bought at the catalogue cost (AED 350 a water heater, plus VAT), promised for day 3.
  purchaseOrder.lines.forEach((l) => {
    l.unitPrice = l.unitCost * 1.05;
  });
  purchaseOrder.total = purchaseOrder.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  purchaseOrder.eta = day(3, 12);
  at(day(1, 17), () => decidePurchaseOrder(purchaseOrder.id, PEOPLE.procurementManager, true));

  /* ---------- Install water heaters: planned finish day 4 ("20 Nov"), finished day 7 ("23 Nov") ---------- */
  const delayedTask = at(day(0, 17), () =>
    createTask({
      title: { en: 'Install water heaters', ar: 'تركيب سخانات المياه' },
      projectId: project.id,
      system: 'plumbing',
      assigneeId: 'emp-25',
      priority: 'high',
      status: 'todo',
      due: day(4, 16),
      plannedStart: day(1, 8),
      plannedFinish: day(4, 16),
      materialRequestId: materialRequest.id,
      purchaseRequestId: pr.id,
      purchaseOrderId: purchaseOrder.id
    })
  );
  at(day(1, 8), () => moveTask(delayedTask.id, 'inProgress'));
  // The 3 water heaters did not arrive by the planned finish: the PM records the delay and the recovery plan.
  const delayRecord = at(day(4, 17), () =>
    setDelayRecord(
      delayedTask.id,
      {
        cause: 'supplierDelay',
        detail: '3 water heaters arrived late',
        ownerId: PEOPLE.projectManager,
        correctiveAction: 'Expedite the supplier and reschedule the installation',
        targetDate: day(7, 16),
        status: 'open',
        materialRequestId: materialRequest.id,
        purchaseOrderId: purchaseOrder.id
      },
      PEOPLE.projectManager
    )
  );
  // The automatic alert sweep escalates an open delay after 3 days late (PM → Technical Manager). It runs on the live
  // clock only, so the escalation of this past delay is written as the sweep writes it.
  delayRecord.escalation = 'technicalManager';
  delayRecord.history.push({ action: 'escalated', by: 'system', at: day(7, 8), level: 'technicalManager' });
  // PO-018 arrives three days after its promised date; the water heaters go to site and are installed.
  at(day(6, 11), () =>
    receiveStock({
      poId: purchaseOrder.id,
      warehouseId: 'wh-dubai',
      by: PEOPLE.storeKeeper,
      lines: purchaseOrder.lines.map((l) => ({ lineId: l.id, qty: l.qty }))
    })
  );
  at(day(6, 12), () => decideMaterialApproval(purchaseOrder.id, true, PEOPLE.technicalManager));
  at(day(6, 13), () => allocateToProject(purchaseOrder.id, PEOPLE.storeKeeper));
  at(day(7, 16), () => moveTask(delayedTask.id, 'done'));
  at(day(7, 17), () =>
    setDelayRecord(
      delayedTask.id,
      {
        cause: 'supplierDelay',
        detail: '3 water heaters arrived late',
        ownerId: PEOPLE.projectManager,
        correctiveAction: 'Expedite the supplier and reschedule the installation',
        targetDate: day(7, 16),
        status: 'resolved',
        materialRequestId: materialRequest.id,
        purchaseOrderId: purchaseOrder.id
      },
      PEOPLE.technicalManager
    )
  );
  Object.assign(delayRecord, {
    detail: {
      en: `3 water heaters arrived late (${materialRequest.code} / ${purchaseOrder.code})`,
      ar: `تأخر وصول 3 سخانات مياه (${materialRequest.code} / ${purchaseOrder.code})`
    },
    correctiveAction: {
      en: 'Expedite the supplier and reschedule the installation',
      ar: 'تسريع التوريد مع المورد وإعادة جدولة التركيب'
    }
  } satisfies Partial<DelayRecord>);

  /* ---------- Approved progress: 75% (day 10), then 100% (day 24) ---------- */
  const approveProgress = (n: number, percent: number) =>
    project.areas.forEach((a) => {
      at(day(n, 15), () => setAreaProgress(project.id, a.id, percent, project.engineerId));
      at(day(n, 17), () => reviewProgress(project.id, project.progressSubmissions[0].id, true, project.pmId));
    });
  approveProgress(10, 75);

  /* ---------- Second installment: due day 17 ("03 Dec"), paid day 21 ("07 Dec"), 4 days late ---------- */
  const secondInvoice = at(day(10, 18), () => createInvoice({ projectId: project.id, termIndex: 1 }));
  at(day(10, 18), () => updateInvoice({ id: secondInvoice.id, dueDate: ymd(17), vatTreatment: 'standard' }));
  at(day(11, 9), () => decideInvoice(secondInvoice.id, true));
  const secondPayment = pay(secondInvoice, 21, 'ENBD-77129860', 'PAY-002');

  /* ---------- Direct labour 4,500 and site expenses 800, each traceable to its record ---------- */
  const labor: [string, number, number, LaborCostEntry['source'], string, string, number][] = [
    ['emp-24', 30, 50, 'timesheet', 'Site supervision', 'الإشراف على الموقع', 20],
    ['emp-25', 40, 40, 'task', 'Install water heaters and basin mixers', 'تركيب سخانات المياه وخلاطات المغاسل', 8],
    [
      'emp-28',
      35,
      40,
      'siteVisit',
      'Booster pumps, DB change-over and testing',
      'مضخات رفع الضغط واستبدال اللوحة والاختبار',
      22
    ]
  ];
  labor.forEach(([employeeId, hours, rate, source, en, ar, n]) =>
    at(day(n, 18), () =>
      recordLaborCost({
        projectId: project.id,
        employeeId,
        date: day(n, 17),
        hours,
        rate,
        source,
        sourceCode: source === 'task' ? delayedTask.code : undefined,
        note: { en, ar }
      })
    )
  );
  const expenses: [L, L, number][] = [
    [
      { en: 'Tools', ar: 'أدوات' },
      { en: 'Pipe fittings, PTFE tape and fixings', ar: 'وصلات مواسير وشريط تفلون ومثبتات' },
      350
    ],
    [
      { en: 'Transport', ar: 'انتقالات' },
      { en: 'Pickup hire for the pump delivery', ar: 'استئجار بيك أب لنقل المضخات' },
      250
    ],
    [{ en: 'Permits', ar: 'تصاريح' }, { en: 'Community access permit', ar: 'تصريح دخول المجمع السكني' }, 200]
  ];
  expenses.forEach(([category, description, amount], i) =>
    at(day(2 + i * 6, 12), () => {
      const row = addPetty({ employeeId: PEOPLE.projectManager, projectId: project.id, category, description, amount });
      decidePetty(row.id, true);
    })
  );

  /* ---------- 100% approved, testing: every mandatory check passed, QC approved by the Technical Manager ---------- */
  approveProgress(24, 100);
  const wf = must(
    workflowCases.find((c) => c.id === project.caseId),
    'Workflow case'
  );
  // Follow-up step (11): raises the testing & commissioning checklists and moves the project to Testing.
  at(day(25, 9), () => completeOperationsStep(wf, 11, PEOPLE.projectManager));
  at(day(26, 11), () =>
    checklists
      .filter((c) => c.projectId === project.id && c.kind === 'testing')
      .forEach((c) => c.items.forEach((i) => setCheckItem(c.id, i.id, 'pass', c.inspectorId)))
  );
  at(day(26, 15), () => reviewQc(project.id, true, PEOPLE.technicalManager));
  at(day(27, 9), () => setProjectStatus(project.id, 'handover', PEOPLE.projectManager));

  /* ---------- Handover certificate HC-001 signed by the customer on the public link (day 28, "14 Dec") ---------- */
  const handoverToken = at(day(27, 10), () =>
    sendHandoverLink(project.id, PEOPLE.projectManager).path.split('/').pop()
  );
  at(day(28, 11), () =>
    withCodes({ handover: 'HC-001' }, () =>
      signHandoverByToken({ token: handoverToken ?? '', signerName: 'Ahmed Salem' })
    )
  );
  if (must(project.handover, 'Handover certificate').certificateCode !== 'HC-001')
    throw new Error('Case study: the handover certificate must be HC-001');

  /* ---------- Final installment 5,250 collected on handover day ---------- */
  const finalInvoice = at(day(28, 12), () => createInvoice({ projectId: project.id, termIndex: 2 }));
  at(day(28, 12), () => decideInvoice(finalInvoice.id, true));
  const finalPayment = pay(finalInvoice, 28, 'ENBD-77135512', 'PAY-003', 14);
  const installments = [advanceInvoice, secondInvoice, finalInvoice];

  /* ---------- Installed water heaters: serial list, warranty from the handover date per the terms ---------- */
  const heaters = Array.from({ length: 8 }, (_, k) =>
    applyDeviceWarranty(
      {
        serial: `FCAL50-001-${String(k + 1).padStart(2, '0')}`,
        model: 'Ferroli CALYPSO-50V',
        name: { en: 'Electric water heater 50 L', ar: 'سخان مياه كهربائي 50 لتر' },
        projectId: project.id,
        system: 'plumbing',
        warrantyStart: '',
        warrantyMonths: 0,
        warrantyEnd: '',
        warrantySource: 'certificate'
      },
      project
    )
  );
  heaters.forEach((d) => {
    if (!devices.some((x) => x.serial === d.serial)) devices.push(d);
  });

  /* ---------- Service: TKT-001, High set by the Maintenance Manager, resolved, confirmed and closed ---------- */
  // Opened on the first working day at least 3 days after handover, at 09:30 local time.
  let ticketDay = 31;
  const opensAt = (n: number) => {
    const d = new Date(start.getTime() + n * DAY);
    d.setHours(9, 30, 0, 0);
    return d;
  };
  while (!isWorkingDay(opensAt(ticketDay), appSettings.businessHours, holidayDates()) && ticketDay < 40) ticketDay++;
  const opened = opensAt(ticketDay).getTime();
  const tick = (hours: number) => new Date(opened + hours * HOUR).toISOString();
  const ticket = at(tick(0), () =>
    issue(
      'ticket',
      'TKT-001',
      () =>
        createTicket(
          {
            kind: 'ticket',
            clientId: client.id,
            projectId: project.id,
            system: 'plumbing',
            subject: { en: 'Master bathroom water heater not heating', ar: 'سخان الحمام الرئيسي لا يسخن' },
            description: {
              en: 'No hot water in the master bathroom since this morning; the heater indicator light is off.',
              ar: 'لا توجد مياه ساخنة في الحمام الرئيسي منذ الصباح، ولمبة بيان السخان مطفأة.'
            },
            serial: heaters[0].serial
          },
          PEOPLE.customerService
        ),
      (r) => r
    )
  );
  const technician = suggestTechnician('plumbing');
  at(tick(0.5), () => assignTicket(ticket.id, technician, PEOPLE.maintenanceManager, 'high'));
  at(tick(1.5), () => startVisit(ticket.id, technician));
  at(tick(3), () =>
    closeTicket(ticket.id, technician, { workDone: 'Reset the tripped safety cut-out and tested the heating element.' })
  );
  at(tick(5), () =>
    confirmTicketClosure(
      ticket.id,
      PEOPLE.customerService,
      'Customer confirmed hot water is back in the master bathroom.'
    )
  );
  // The SLA follows the priority the Maintenance Manager set: 4 business hours from opening.
  if (
    ticket.slaDue !==
    addBusinessHours(ticket.openedAt, appSettings.slaHours.high, appSettings.businessHours, holidayDates())
  )
    throw new Error('Case study: TKT-001 must carry the High SLA');

  /* ---------- Campaign MKT-004: 18 manual leads, 7 of them linked opportunities ---------- */
  attributeCampaignLeads(lead.id);
  // Fewer open leads are seeded than the campaign brought in: the rest are entered by hand, still being followed up.
  const extra: [string, string, string][] = [
    ['Khalid Al Marri', '+971 55 418 2290', 'khalid.almarri@example.com'],
    ['Mariam Haddad', '+971 52 730 1184', 'mariam.haddad@example.com'],
    ['Omar Farouk', '+971 56 902 4417', 'omar.farouk@example.com']
  ];
  extra
    .slice(0, Math.max(0, CAMPAIGN_LEADS - leads.filter((l) => l.campaignId === 'MKT-004').length))
    .forEach(([leadName, phone, email], i) =>
      at(day(-12 + i * 5), () =>
        captureLead(
          {
            name: leadName,
            contact: leadName,
            phone,
            email,
            cityId: 'dubai',
            campaignId: 'MKT-004',
            systems: ['plumbing'],
            projectType: 'fitout',
            value: 20_000 + i * 5_000,
            ownerId: PEOPLE.salesEngineer,
            nextFollowUp: daysFromNow(2 + i)
          },
          PEOPLE.salesEngineer
        )
      )
    );

  // The story happened weeks ago: its notifications are history, not news.
  store
    .getState()
    .notifications.items.filter((n) => !before.has(n.id))
    .forEach((n) => store.dispatch(markRead(n.id)));

  seeded = {
    client,
    deal,
    lead,
    boq,
    quotation,
    contract,
    advanceInvoice,
    payment: firstPayment,
    installments,
    payments: [firstPayment, secondPayment, finalPayment],
    handoff,
    project,
    supplier,
    materialRequest,
    stockIssue: allocation,
    purchaseOrder,
    delayedTask,
    delayRecord,
    heaters,
    ticket
  };
  return seeded;
}

/**
 * The proposal's campaign figures: 18 leads entered by hand from MKT-004, 7 of which became opportunities
 * (converted to a client and surveyed). The case-study lead is one of each; the others are re-attributed from the
 * seeded leads (Instagram campaign first), with their opportunity and client.
 */
function attributeCampaignLeads(caseLeadId: string) {
  const pool = leads.filter((l) => l.id !== caseLeadId && l.status !== 'disqualified' && l.campaignId !== 'MKT-004');
  const prefer = (list: typeof pool) => [
    ...list.filter((l) => l.campaignId === 'MKT-002'),
    ...list.filter((l) => l.campaignId !== 'MKT-002')
  ];
  const picked = [
    ...prefer(pool.filter((l) => l.status === 'converted')).slice(0, CAMPAIGN_OPPORTUNITIES - 1),
    ...prefer(pool.filter((l) => l.status !== 'converted')).slice(0, CAMPAIGN_LEADS - CAMPAIGN_OPPORTUNITIES)
  ];
  picked.forEach((l) => {
    l.campaignId = 'MKT-004';
    const deal = deals.find((d) => d.id === l.dealId);
    if (deal) deal.campaignId = 'MKT-004';
    const client = clientById[l.clientId];
    if (client) client.campaignId = 'MKT-004';
  });
}
