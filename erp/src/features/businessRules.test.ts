import { describe, expect, it } from 'vitest';
import {
  approveBoq,
  approveQuotation,
  captureLead,
  completeSigning,
  completeSurvey,
  convertLead,
  convertToProject,
  generateQuotation,
  rejectBoq,
  reviewPaymentSchedule,
  saveBoq,
  signContractPage,
  submitBoq,
  submitQuotation
} from './handoff/engine';
import { projectGate } from './handoff/gate';
import {
  addDocument,
  addMilestone,
  addSiteReport,
  checkIn,
  checkOut,
  createMaterialRequest,
  createTask,
  decideTeam,
  moveTask,
  proposeTeam,
  registerProject,
  reviewBaseline,
  submitBaseline,
  reschedulePhase,
  reviewQc,
  setAreaProgress,
  setCheckItem,
  setProjectStatus,
  signHandover
} from './operations/engine';
import { teamBlocker } from './projects/team';
import { decideRefund, demoProof, recordPayment, requestRefund, verifyPayment, failPayment } from './backoffice/engine';
import { contracts } from '../data/chain';
import { invoices, payments } from '../data/finance';
import { checklists, projects } from '../data/projects';
import { boqTotals } from '../utils/boq';
import { financials, mandatoryTestBlockers, recognizedRevenue } from '../utils/projects';
import { seedCaseStudy } from '../mocks/caseStudy';
import { campaignRows } from '../mocks/attribution';
import { daysBetween } from './projects/delays';
import { completeSigningByToken, sendSigningLink, signPageByToken } from './portal/engine';

/** The customer signs every page through the signing link and completes: staff have no signing path. */
function signViaLink(contractId: string) {
  const token = sendSigningLink(contractId, 'emp-4', { otp: false }).path.split('/').pop() ?? '';
  contracts
    .find((c) => c.id === contractId)!
    .pages.forEach((p) => signPageByToken({ token, pageId: p.id, signerName: 'Client', method: 'typed' }));
  completeSigningByToken({ token });
}

const TECH_MANAGER = 'emp-11';
const SALES_ENGINEER = 'emp-4';
const CEO = 'emp-1';
const GM = 'emp-2';
const ACCOUNTANT = 'emp-13';

let n = 0;
/** A fresh deal taken through survey, so each test starts from its own BOQ. */
function newBoq() {
  n += 1;
  const { lead } = captureLead({
    name: `Rules client ${n}`,
    contact: `Contact ${n}`,
    phone: `+971 50 000 ${String(1000 + n)}`,
    email: `rules${n}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-002',
    systems: ['masonry'],
    projectType: 'fitout',
    value: 20_000,
    ownerId: SALES_ENGINEER
  });
  const { survey } = convertLead(lead.id);
  return completeSurvey(survey.id).boq;
}

function approvedBoq() {
  const boq = newBoq();
  submitBoq(boq.code);
  approveBoq(boq.code, TECH_MANAGER);
  return boq;
}

/** A draft contract from an approved BOQ and a GM-approved quotation. */
function draftContract() {
  const q = generateQuotation(approvedBoq().code);
  submitQuotation(q.id, SALES_ENGINEER);
  reviewPaymentSchedule(q.id, ACCOUNTANT, true);
  return approveQuotation(q.id, GM).contract;
}

const advanceOf = (contractId: string) => invoices.find((i) => i.contractId === contractId && i.kind === 'advance')!;

describe('BOQ approval', () => {
  it('needs an approved BOQ before a quotation', () => {
    const boq = newBoq();
    expect(() => generateQuotation(boq.code)).toThrow('boq.blocked.notApproved');
    submitBoq(boq.code);
    expect(() => generateQuotation(boq.code)).toThrow('boq.blocked.notApproved');
  });

  it('lets only roles with Technical approval approve or reject', () => {
    const boq = newBoq();
    submitBoq(boq.code);
    expect(() => approveBoq(boq.code, SALES_ENGINEER)).toThrow('boq.blocked.approver');
    expect(() => rejectBoq(boq.code, SALES_ENGINEER, 'too expensive')).toThrow('boq.blocked.approver');
    approveBoq(boq.code, TECH_MANAGER);
    expect(boq.status).toBe('approved');
    expect(boq.approvedBy).toBe(TECH_MANAGER);
    expect(generateQuotation(boq.code).boqCode).toBe(boq.code);
  });

  it('is never approved by whoever edited or submitted it', () => {
    const boq = newBoq();
    const edited = structuredClone(boq);
    edited.items[0].qty += 1;
    saveBoq(edited, GM);
    submitBoq(boq.code, CEO);
    expect(() => approveBoq(boq.code, GM)).toThrow('boq.blocked.ownBoq');
    expect(() => approveBoq(boq.code, CEO)).toThrow('boq.blocked.ownBoq');
    expect(approveBoq(boq.code, TECH_MANAGER).status).toBe('approved');
  });

  it('records the rejection reason and reopens the BOQ as a new version when edited', () => {
    const boq = newBoq();
    submitBoq(boq.code);
    expect(() => rejectBoq(boq.code, TECH_MANAGER, '  ')).toThrow('boq.blocked.reason');
    rejectBoq(boq.code, TECH_MANAGER, 'Use the cheaper block supplier');
    expect(boq.status).toBe('rejected');
    expect(boq.rejectionReason).toBe('Use the cheaper block supplier');

    const version = boq.version;
    const edited = structuredClone(boq);
    edited.items[0].qty += 2;
    saveBoq(edited, 'emp-10');
    expect(boq.status).toBe('draft');
    expect(boq.version).toBe(version + 1);
    expect(boq.history[0]).toMatchObject({ version, status: 'rejected', replacedBy: 'emp-10' });
    expect(boq.history[0].items[0].qty).toBe(edited.items[0].qty - 2);
    expect(boq.rejectionReason).toBeUndefined();
  });

  it('keeps no new version when nothing changed, and locks a submitted BOQ', () => {
    const boq = newBoq();
    saveBoq(structuredClone(boq));
    expect(boq.history).toHaveLength(0);
    submitBoq(boq.code);
    expect(() => saveBoq(structuredClone(boq))).toThrow('boq.blocked.locked');
  });
});

describe('project creation gate', () => {
  it('needs every page signed and the first installment verified', () => {
    const contract = draftContract();
    expect(contract.pages.length).toBeGreaterThan(1);
    expect(() => convertToProject(contract.id)).toThrow('contracts.blocked.pages');

    signContractPage(contract.id, contract.pages[0].id, 'Client', { method: 'typed' });
    expect(contract.status).toBe('draft');
    expect(projectGate(contract)).toMatchObject({ pagesSigned: 1, firstPaymentVerified: false, ready: false });
    expect(() => convertToProject(contract.id)).toThrow('contracts.blocked.pages');

    contract.pages.slice(1).forEach((p) => signContractPage(contract.id, p.id, 'Client', { method: 'typed' }));
    // Every page signed is not enough on its own: signing must be completed explicitly.
    expect(contract.status).toBe('draft');
    completeSigning(contract.id, 'client');
    expect(contract.status).toBe('signed');
    const invoice = advanceOf(contract.id);
    expect(invoice).toBeDefined();
    expect(() => convertToProject(contract.id)).toThrow('contracts.blocked.payment');

    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'bank',
      reference: `GATE-${contract.code}`,
      by: ACCOUNTANT
    });
    expect(payment.status).toBe('pending');
    expect(() => convertToProject(contract.id)).toThrow('contracts.blocked.payment');

    verifyPayment(payment.id, GM, demoProof('bank-advice'));
    expect(projectGate(contract).ready).toBe(true);
    const handoff = convertToProject(contract.id);
    expect(handoff.contractCode).toBe(contract.code);
  });

  it('counts only verified cash on the new project instead of assuming the first milestone', () => {
    const contract = draftContract();
    signViaLink(contract.id);
    const invoice = advanceOf(contract.id);
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'bank',
      reference: `REG-${contract.code}`,
      by: ACCOUNTANT
    });
    verifyPayment(payment.id, GM, demoProof('bank-advice'));
    const handoff = convertToProject(contract.id);
    const project = registerProject({
      handoffId: handoff.id,
      title: handoff.title,
      pmId: 'emp-12',
      engineerId: TECH_MANAGER,
      supervisorId: 'emp-24',
      technicianIds: [],
      consultantId: handoff.consultantId,
      contractorId: handoff.contractorId,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 86_400_000).toISOString()
    });
    expect(project.received).toBe(invoice.net);
    expect(invoice.projectId).toBe(project.id);
  });

  it('blocks registering a hand-off whose contract lost its verified payment', () => {
    const contract = draftContract();
    signViaLink(contract.id);
    const invoice = advanceOf(contract.id);
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'bank',
      reference: `REF-${contract.code}`,
      by: ACCOUNTANT
    });
    verifyPayment(payment.id, GM, demoProof('bank-advice'));
    const handoff = convertToProject(contract.id);
    requestRefund(payment.id, ACCOUNTANT, 'Client cancelled');
    decideRefund(payment.id, true, GM);
    expect(() =>
      registerProject({
        handoffId: handoff.id,
        title: handoff.title,
        pmId: 'emp-12',
        engineerId: TECH_MANAGER,
        supervisorId: 'emp-24',
        technicianIds: [],
        consultantId: handoff.consultantId,
        contractorId: handoff.contractorId,
        startDate: new Date().toISOString(),
        endDate: new Date().toISOString()
      })
    ).toThrow('contracts.blocked.payment');
  });
});

describe('payments', () => {
  function signedInvoice() {
    const contract = draftContract();
    signViaLink(contract.id);
    return advanceOf(contract.id);
  }

  it('ignores a repeated submission with the same idempotency key', () => {
    const invoice = signedInvoice();
    const input = {
      invoiceId: invoice.id,
      amount: 1_000,
      method: 'bank' as const,
      reference: 'TRX-A',
      by: ACCOUNTANT,
      idempotencyKey: `key-${invoice.id}`
    };
    const first = recordPayment(input);
    const count = payments.length;
    const again = recordPayment({ ...input, reference: 'typed differently' });
    expect(first.duplicateIgnored).toBe(false);
    expect(again).toEqual({ payment: first.payment, duplicateIgnored: true });
    expect(payments.length).toBe(count);
  });

  it('ignores the same bank reference on the same invoice, unless the first one failed', () => {
    const invoice = signedInvoice();
    const pay = (key: string) =>
      recordPayment({
        invoiceId: invoice.id,
        amount: 500,
        method: 'bank',
        reference: ' trx-77 ',
        by: ACCOUNTANT,
        idempotencyKey: key
      });
    const first = pay('k1');
    expect(pay('k2').duplicateIgnored).toBe(true);
    failPayment(first.payment.id, ACCOUNTANT);
    expect(pay('k3').duplicateIgnored).toBe(false);
  });

  it('counts a payment only once Finance verifies it, and reverses it on refund', () => {
    const invoice = signedInvoice();
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'cash',
      reference: 'CASH-1',
      by: ACCOUNTANT
    });
    expect(invoice.paid).toBe(0);
    expect(() => verifyPayment(payment.id, ACCOUNTANT, demoProof('bank-advice'))).toThrow('finance.pay.ownReceipt');
    verifyPayment(payment.id, GM, demoProof('bank-advice'));
    expect(invoice.paid).toBe(invoice.total);
    // FIN-01: paid, but still a proforma until Accounts issues its tax invoice.
    expect(invoice.status).toBe('proforma');
    // The refund waits for the GM; whoever asked for it never decides it.
    requestRefund(payment.id, ACCOUNTANT, 'Client cancelled');
    expect(invoice.paid).toBe(invoice.total);
    expect(() => decideRefund(payment.id, true, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    decideRefund(payment.id, false, GM);
    expect(payment.status).toBe('verified');
    requestRefund(payment.id, ACCOUNTANT, 'Client cancelled');
    decideRefund(payment.id, true, GM);
    expect(invoice.paid).toBe(0);
    expect(payment.status).toBe('refunded');
  });

  it('refuses a receipt above what is left to pay, instead of cutting it', () => {
    const invoice = signedInvoice();
    const receipt = { invoiceId: invoice.id, method: 'bank' as const, reference: 'OVER-1', by: ACCOUNTANT };
    expect(() => recordPayment({ ...receipt, amount: invoice.total + 1 })).toThrow('finance.pay.overBalance');
    expect(recordPayment({ ...receipt, amount: invoice.total }).payment.amount).toBe(invoice.total);
  });

  it('never blocks a running project because an installment is late', () => {
    const running = projects.find((p) => p.status === 'execution')!;
    const late = invoices.find((i) => i.projectId === running.id) ?? invoices[0];
    late.status = 'overdue';
    expect(() => setProjectStatus(running.id, 'execution', 'emp-12')).not.toThrow();
  });
});

describe('financial figures', () => {
  it('computes recognized revenue as approved progress x contract value', () => {
    const areas = [{ percent: 20 }, { percent: 40 }] as { percent: number }[];
    expect(recognizedRevenue({ value: 25_000, areas } as never)).toBe(7_500);
  });

  it('keeps contract value, cash collected and recognized revenue apart', () => {
    const p = projects.find((x) => x.status === 'execution')!;
    const fin = financials(p, []);
    expect(fin.contractValue).toBe(p.value);
    expect(fin.cashCollected).toBe(p.received);
    expect(fin.recognizedRevenue).toBe(recognizedRevenue(p));
  });
});

describe('mandatory tests', () => {
  it('blocks completion and handover until every mandatory test passes', () => {
    const p = projects.find((x) => x.status === 'testing' && checklists.some((c) => c.projectId === x.id))!;
    const own = checklists.filter((c) => c.projectId === p.id);
    const mandatory = own.flatMap((c) => c.items.filter((i) => i.mandatory).map((i) => ({ c, i })));
    expect(mandatory.length).toBeGreaterThan(0);

    mandatory.forEach(({ c, i }) => setCheckItem(c.id, i.id, 'pass'));
    setCheckItem(mandatory[0].c.id, mandatory[0].i.id, 'fail');
    expect(mandatoryTestBlockers(checklists, p.id)).toHaveLength(1);
    expect(() => setProjectStatus(p.id, 'completed', 'emp-12')).toThrow('projects.blocked.mandatoryTests');
    expect(() => signHandover(p.id, 'Client', new Date().toISOString(), 12, 'emp-12')).toThrow(
      'projects.blocked.mandatoryTests'
    );

    setCheckItem(mandatory[0].c.id, mandatory[0].i.id, 'pass');
    own.filter((c) => c.kind === 'qc').forEach((c) => c.items.forEach((i) => setCheckItem(c.id, i.id, 'fail')));
    expect(mandatoryTestBlockers(checklists, p.id)).toHaveLength(0);
    reviewQc(p.id, true, TECH_MANAGER);
    expect(signHandover(p.id, 'Client', new Date().toISOString(), 12, 'emp-12').status).toBe('completed');
  });
});

describe('case study', () => {
  const cs = seedCaseStudy();

  it('connects every record of the story', () => {
    expect(cs.client.code).toBe('CUS-001');
    expect(cs.client.name.en).toBe('Ahmed Salem');
    expect(cs.lead.campaignId).toBe('MKT-004');
    expect(cs.deal.code).toBe('OP-2026-001');
    expect(cs.deal.title.en).toBe('Villa MEP Upgrade – Dubai Hills');
    expect(cs.boq).toMatchObject({ code: 'BOQ-001', version: 1, status: 'quoted', approvedBy: TECH_MANAGER });
    expect(cs.quotation.code).toBe('QT-001');
    expect(cs.handoff.code).toBe('PRJ-2026-001');
    expect(cs.project.code).toBe('PRJ-2026-001');
    expect(cs.project.status).toBe('completed');
    expect(cs.ticket.code).toBe('TKT-001');
    expect(cs.supplier.code).toBe('SUP-06');
  });

  it('prices the BOQ and quotation exactly', () => {
    const totals = boqTotals(cs.boq);
    expect(totals.materialsCost).toBe(11_200);
    expect(totals.servicesCost).toBe(5_300);
    expect(totals.totalCost).toBe(16_500);
    expect(cs.quotation).toMatchObject({ currency: 'AED', net: 25_000, cost: 16_500, vat: 5, total: 26_250 });
    expect(cs.quotation.total - cs.quotation.net).toBe(1_250);
    expect(cs.quotation.net - cs.quotation.cost).toBe(8_500);
    expect(Math.round(((cs.quotation.net - cs.quotation.cost) / cs.quotation.net) * 100)).toBe(34);
  });

  it('collects the first of three installments before the project, then the rest', () => {
    const totals = cs.contract.milestones.map((m) => Math.round((cs.contract.total * m.percent) / 100));
    expect(totals).toEqual([10_500, 10_500, 5_250]);
    expect(cs.advanceInvoice.total).toBe(10_500);
    expect(cs.payment.status).toBe('verified');
    expect(cs.contract.pages.every((p) => p.signedAt)).toBe(true);
    expect(cs.payments.map((p) => [p.code, p.amount, p.status])).toEqual([
      ['PAY-001', 10_500, 'verified'],
      ['PAY-002', 10_500, 'verified'],
      ['PAY-003', 5_250, 'verified']
    ]);
    expect(cs.installments.map((i) => [i.total, i.status])).toEqual([
      [10_500, 'paid'],
      [10_500, 'paid'],
      [5_250, 'paid']
    ]);
    // The first installment was verified on the project start day ("16 Nov").
    expect(cs.payment.verifiedAt?.slice(0, 10)).toBe(cs.project.startDate.slice(0, 10));
    // The second fell due 17 days after the start ("03 Dec") and was paid 4 days late ("07 Dec").
    const [, second] = cs.installments;
    expect(daysBetween(cs.project.startDate, second.dueDate)).toBe(17);
    expect(daysBetween(second.dueDate, cs.payments[1].date)).toBe(4);
    expect(cs.project.received).toBe(25_000);
    expect(cs.installments.reduce((s, i) => s + i.total - i.paid, 0)).toBe(0);
    expect(Math.round(financials(cs.project, []).margin)).toBe(34);
    expect(contracts.find((c) => c.id === cs.contract.id)?.status).toBe('converted');
  });

  it('buys only the water heaters that are not in stock', () => {
    expect(cs.materialRequest.code).toBe('MR-005');
    expect(cs.materialRequest.lines[0]).toMatchObject({ qty: 8, inStock: 5 });
    expect(cs.purchaseOrder.code).toBe('PO-018');
    expect(cs.purchaseOrder.supplierId).toBe(cs.supplier.id);
    expect(cs.purchaseOrder.lines).toHaveLength(1);
    expect(cs.purchaseOrder.lines[0].qty).toBe(3);
  });

  it('has a task finished three days late because of the supplier delivery', () => {
    expect(cs.delayedTask.title.en).toBe('Install water heaters');
    // Planned finish 4 days after the project start ("20 Nov"), finished 3 days later ("23 Nov").
    expect(daysBetween(cs.project.startDate, cs.delayedTask.plannedFinish!)).toBe(4);
    expect(daysBetween(cs.delayedTask.plannedFinish!, cs.delayedTask.actualFinish!)).toBe(3);
    expect(cs.delayRecord.status).toBe('resolved');
    expect(cs.delayedTask.purchaseOrderId).toBe(cs.purchaseOrder.id);
    expect(cs.delayRecord.detail.en).toContain('PO-018');
  });

  it('is completed and handed over: tests passed, QC approved, HC-001 signed by the customer', () => {
    const p = cs.project;
    expect(daysBetween(p.startDate, p.endDate)).toBe(28);
    expect(mandatoryTestBlockers(checklists, p.id)).toEqual([]);
    expect(
      checklists.filter((c) => c.projectId === p.id && c.kind === 'testing').every((c) => c.reviewedBy === TECH_MANAGER)
    ).toBe(true);
    expect(p.handover).toMatchObject({ certificateCode: 'HC-001', signedBy: 'Ahmed Salem' });
    expect(p.handover?.signedAt?.slice(0, 10)).toBe(p.endDate.slice(0, 10));
    expect(p.areas.every((a) => a.percent === 100)).toBe(true);
    expect(p.progressSubmissions.some((s) => s.status === 'approved' && s.reportedPercent === 75)).toBe(true);
    expect(cs.stockIssue.code).toBe('ISS-010');
    expect(cs.stockIssue.lines[0]).toMatchObject({ model: 'CALYPSO-50V', qty: 5 });
    expect(cs.purchaseOrder.decidedBy).toBe('emp-46');
    // Nothing in the story lies in the future.
    expect(p.handover!.signedAt! < new Date().toISOString()).toBe(true);
  });

  it('puts the water heaters under warranty from handover and closes TKT-001 after Customer Service confirms', () => {
    const start = cs.project.handover!.signedAt!.slice(0, 10);
    expect(cs.heaters).toHaveLength(8);
    expect(cs.heaters.every((d) => d.warrantyStart === start && d.warrantySource === 'certificate')).toBe(true);
    expect(cs.ticket).toMatchObject({
      code: 'TKT-001',
      priority: 'high',
      status: 'closed',
      serial: cs.heaters[0].serial
    });
    expect(cs.ticket.closure?.confirmedBy).toBe('emp-48');
    expect(cs.ticket.resolvedAt! <= cs.ticket.slaDue).toBe(true);
    expect(cs.ticket.openedAt > cs.project.handover!.signedAt!).toBe(true);
  });

  it('attributes 18 leads to MKT-004, 7 of them opportunities', () => {
    const row = campaignRows().find((r) => r.id === 'MKT-004')!;
    expect(row).toMatchObject({
      budget: 5_000,
      spent: 3_250,
      impressions: 36_000,
      clicks: 1_400,
      leads: 18,
      clients: 7
    });
  });
});

describe('project team approval gate', () => {
  /** A project registered from a fresh, signed and paid contract: its proposed team waits for the Technical Manager. */
  function registeredProject() {
    const contract = draftContract();
    signViaLink(contract.id);
    const invoice = advanceOf(contract.id);
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'bank',
      reference: `TEAM-${contract.code}`,
      by: ACCOUNTANT
    });
    verifyPayment(payment.id, GM, demoProof('bank-advice'));
    const handoff = convertToProject(contract.id);
    return registerProject({
      handoffId: handoff.id,
      title: handoff.title,
      pmId: 'emp-12',
      engineerId: TECH_MANAGER,
      supervisorId: 'emp-24',
      technicianIds: ['emp-25'],
      consultantId: handoff.consultantId,
      contractorId: handoff.contractorId,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 86_400_000).toISOString()
    });
  }
  const task = (projectId: string) => ({
    title: { en: 'Build blockwork', ar: 'بناء البلوك' },
    projectId,
    system: 'masonry' as const,
    assigneeId: 'emp-25',
    priority: 'medium' as const,
    status: 'todo' as const,
    due: new Date(Date.now() + 7 * 86_400_000).toISOString()
  });
  const materialRequest = (projectId: string) => ({
    projectId,
    requestedBy: TECH_MANAGER,
    neededBy: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    lines: [
      {
        id: 'l-1',
        system: 'masonry' as const,
        name: { en: 'Hollow block', ar: 'بلوك مفرغ' },
        brand: 'Dunestone',
        model: 'BLK-TEST-1',
        qty: 1,
        unitCost: 100
      }
    ]
  });
  const report = (projectId: string) => ({
    projectId,
    authorId: TECH_MANAGER,
    date: new Date().toISOString(),
    summary: { en: 'Day one', ar: 'اليوم الأول' },
    crew: 2,
    hours: 8,
    photos: []
  });
  const PENDING = 'projects.blocked.teamPending';

  it('blocks execution until the Technical Manager approves the team, but keeps planning open', () => {
    const p = registeredProject();
    expect(p.teamAssignment?.status).toBe('pending');
    expect(teamBlocker(p)).toBe(PENDING);

    expect(() => createTask(task(p.id))).toThrow(PENDING);
    expect(() => checkIn('emp-25', p.id)).toThrow(PENDING);
    expect(() => createMaterialRequest(materialRequest(p.id))).toThrow(PENDING);
    expect(() => setAreaProgress(p.id, p.areas[0].id, 20, TECH_MANAGER)).toThrow(PENDING);
    expect(() => addSiteReport(report(p.id))).toThrow(PENDING);
    expect(() => setProjectStatus(p.id, 'execution', 'emp-12')).toThrow(PENDING);

    addMilestone(p.id, 'Kick-off', new Date().toISOString());
    reschedulePhase(p.id, { phaseId: p.phases[0].id, days: 2, reason: 'Site not ready' }, 'emp-12');
    const upload = {
      type: 'drawing' as const,
      title: 'Site plan',
      documentDate: '2026-11-01',
      file: { name: 'site-plan.pdf', type: 'application/pdf', size: 1200, url: 'data:application/pdf;base64,AA==' }
    };
    addDocument(p.id, upload, 'emp-12');
    expect(addDocument(p.id, { ...upload, title: ' site  PLAN ' }, 'emp-12')).toMatchObject({
      version: 2,
      title: 'Site plan'
    });
    expect(p.documents).toHaveLength(2);
    expect(() => addDocument(p.id, { ...upload, file: { ...upload.file, size: 11 * 1024 * 1024 } }, 'emp-12')).toThrow(
      'opsForms.doc.blocked.size'
    );

    decideTeam(p.id, true, TECH_MANAGER);
    expect(teamBlocker(p)).toBeUndefined();
    const created = createTask(task(p.id));
    moveTask(created.id, 'inProgress');
    expect(created.actualStart).toBeDefined();
    checkIn('emp-25', p.id);
    checkOut('emp-25');
    expect(setAreaProgress(p.id, p.areas[0].id, 20, TECH_MANAGER).progressSubmissions[0]).toMatchObject({
      status: 'pending',
      reportedBy: TECH_MANAGER
    });
    // PRJ-02: work starts once the Technical Manager approved the baseline the PM submitted.
    expect(() => setProjectStatus(p.id, 'execution', 'emp-12')).toThrow('projects.blocked.baselinePending');
    submitBaseline(p.id, 'emp-12');
    reviewBaseline(p.id, true, TECH_MANAGER);
    expect(setProjectStatus(p.id, 'execution', 'emp-12').status).toBe('execution');
  });

  it('keeps blocking after a rejection, and keeps the approved team working while a new one is proposed', () => {
    const p = registeredProject();
    decideTeam(p.id, false, TECH_MANAGER, 'Supervisor is needed elsewhere');
    expect(() => createTask(task(p.id))).toThrow(PENDING);

    proposeTeam(
      p.id,
      { engineerId: TECH_MANAGER, supervisorId: 'emp-24', technicianIds: ['emp-25'] },
      'emp-12',
      'Again'
    );
    expect(() => createTask(task(p.id))).toThrow(PENDING);
    decideTeam(p.id, true, TECH_MANAGER);
    proposeTeam(p.id, { engineerId: 'emp-19', supervisorId: 'emp-17', technicianIds: ['emp-24'] }, 'emp-12', 'Swap');
    expect(p.teamAssignment?.status).toBe('pending');
    expect(p.engineerId).toBe(TECH_MANAGER);
    expect(teamBlocker(p)).toBeUndefined();
    expect(createTask(task(p.id)).projectId).toBe(p.id);
  });

  it('leaves the case study project, whose team is approved, unaffected', () => {
    const { project } = seedCaseStudy();
    expect(teamBlocker(project)).toBeUndefined();
    expect(createTask(task(project.id)).projectId).toBe(project.id);
  });
});
