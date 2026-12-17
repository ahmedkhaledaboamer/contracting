import { describe, expect, it } from 'vitest';
import {
  approveBoq,
  approveQuotation,
  captureLead,
  completeSurvey,
  convertLead,
  convertToProject,
  duplicateLeadAudit,
  generateQuotation,
  reviewPaymentSchedule,
  submitBoq,
  submitQuotation
} from './handoff/engine';
import {
  confirmSiteReceipt,
  createVariation,
  ensureMinimumStockDraft,
  receiveStock,
  registerProject,
  reviewProgress,
  reviewQc,
  reviewVariation,
  setAreaProgress,
  setCheckItem,
  setDirectToSite,
  setProjectStatus,
  updateVariation
} from './operations/engine';
import { demoProof, recordPayment, verifyPayment } from './backoffice/engine';
import { computeAutomaticAlerts, delayReports, reminderLogs, resetAutomaticAlertsForTests } from './alerts/engine';
import { checklists, projects } from '../data/projects';
import { invoices } from '../data/finance';
import { inventory } from '../data/inventory';
import { costPostings, materialRequests, purchaseOrders, purchaseRequests } from '../data/procurement';
import { clients } from '../data/clients';
import { contracts } from '../data/chain';
import { nextCode, appSettings } from '../data/settings';
import { addBusinessHours } from '../utils/businessTime';
import { projectProgress } from '../utils/projects';
import { qcRejectReasonSchema, variationSchema } from './projects/schemas';
import { directSiteReceiptSchema } from './procurement/schemas';
import type { AppNotification } from '../types/domain';
import type { AmcContract, Invoice } from '../types/backoffice';
import type { PurchaseOrder, TechTask } from '../types/operations';
import { completeSigningByToken, sendSigningLink, signPageByToken } from './portal/engine';

/** The customer signs every page through the signing link and completes: staff have no signing path. */
function signViaLink(contractId: string) {
  const token = sendSigningLink(contractId, 'emp-4', { otp: false }).path.split('/').pop() ?? '';
  contracts
    .find((c) => c.id === contractId)!
    .pages.forEach((p) => signPageByToken({ token, pageId: p.id, signerName: 'Client', method: 'typed' }));
  completeSigningByToken({ token });
}

let serial = 0;
const unique = () => `${Date.now()}-${++serial}`;

function approvedQuote(projectType: 'fitout' | 'construction' = 'fitout') {
  const token = unique();
  const systems = projectType === 'construction' ? (['concrete'] as const) : (['masonry'] as const);
  const { deal, lead } = captureLead({
    name: `Proposal ${token}`,
    contact: `Contact ${token}`,
    phone: `+97150${token.replace(/\D/g, '').slice(-7)}`,
    email: `proposal-${token}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-002',
    systems: [...systems],
    projectType,
    value: 50_000,
    ownerId: 'emp-4'
  });
  const { survey } = convertLead(lead.id);
  const { boq } = completeSurvey(survey.id);
  submitBoq(boq.code);
  approveBoq(boq.code, 'emp-11');
  const quotation = generateQuotation(boq.code);
  return { deal, lead, survey, boq, quotation };
}

describe('approved proposal rules', () => {
  it('1. blocks completion until mandatory tests pass and the Technical Manager approves QC', () => {
    const project = projects.find((row) =>
      checklists.some((list) => list.projectId === row.id && list.kind === 'testing')
    )!;
    checklists
      .filter((list) => list.projectId === project.id && list.kind === 'testing')
      .forEach((list) => {
        list.reviewStatus = 'pending';
        list.items
          .filter((item) => item.mandatory)
          .forEach((item) => {
            item.state = 'pass';
          });
      });
    expect(() => setProjectStatus(project.id, 'completed', project.pmId)).toThrow('projects.blocked.qcApproval');
    expect(() => reviewQc(project.id, false, 'emp-11')).toThrow('projects.qc.reasonRequired');
    expect(qcRejectReasonSchema.safeParse({ reason: 'No' }).success).toBe(false);
    expect(() => reviewQc(project.id, true, project.pmId)).toThrow('projects.qc.onlyTechnicalManager');
    reviewQc(project.id, true, 'emp-11');
    // A changed result voids the approval: QC sees the new results before completion.
    const list = checklists.find((l) => l.projectId === project.id && l.kind === 'testing')!;
    const optional = list.items.find((item) => !item.mandatory) ?? list.items[0];
    const previous = optional.state;
    setCheckItem(list.id, optional.id, previous === 'pass' ? 'fail' : 'pass');
    expect(list.reviewStatus).toBe('pending');
    setCheckItem(list.id, optional.id, 'pass');
    reviewQc(project.id, true, 'emp-11');
    // Tests and QC are not enough: the customer must have signed the handover certificate.
    const handover = project.handover;
    project.handover = undefined;
    expect(() => setProjectStatus(project.id, 'completed', project.pmId)).toThrow(
      'projects.blocked.handoverCertificate'
    );
    project.handover = {
      certificateCode: 'HC-TEST',
      warrantyStart: new Date().toISOString(),
      warrantyMonths: 12,
      signedBy: 'Client',
      signedAt: new Date().toISOString()
    };
    expect(setProjectStatus(project.id, 'completed', project.pmId).status).toBe('completed');
    project.handover = handover ?? project.handover;
  });

  it('2. uses only Project Manager-approved progress', () => {
    const project = projects.find((row) => row.areas.length > 0)!;
    const before = projectProgress(project);
    setAreaProgress(project.id, project.areas[0].id, 99, project.engineerId);
    const report = project.progressSubmissions[0];
    expect(projectProgress(project)).toBe(before);
    expect(() => reviewProgress(project.id, report.id, true, project.engineerId)).toThrow('projects.progress.onlyPm');
    reviewProgress(project.id, report.id, true, project.pmId);
    expect(projectProgress(project)).not.toBe(before);
    expect(() => reviewProgress(project.id, report.id, true, project.pmId)).toThrow(
      'projects.progress.alreadyReviewed'
    );

    // Executed BOQ quantities are reported the same way and cannot exceed the BOQ.
    const item = project.boqItems[0];
    expect(() =>
      setAreaProgress(project.id, project.areas[0].id, 50, project.engineerId, {
        boqItemId: item.id,
        qty: item.qty + 1
      })
    ).toThrow('projects.progress.qtyOverBoq');
    setAreaProgress(project.id, project.areas[0].id, 50, project.engineerId, { boqItemId: item.id, qty: 1 });
    expect(project.progressSubmissions[0]).toMatchObject({ boqItemId: item.id, executedQty: 1, status: 'pending' });

    // Two reports that each fit the BOQ but not together: only one of them can be approved.
    const left =
      item.qty -
      project.progressSubmissions
        .filter((s) => s.status === 'approved' && s.boqItemId === item.id)
        .reduce((sum, s) => sum + (s.executedQty ?? 0), 0);
    setAreaProgress(project.id, project.areas[0].id, 50, project.engineerId, { boqItemId: item.id, qty: left });
    const [full, one] = project.progressSubmissions;
    reviewProgress(project.id, one.id, true, project.pmId);
    expect(() => reviewProgress(project.id, full.id, true, project.pmId)).toThrow('projects.progress.qtyOverBoq');
    expect(() => setAreaProgress(project.id, project.areas[0].id, 50, project.pmId)).toThrow(
      'projects.progress.siteTeamOnly'
    );
  });

  it('3. requires Accounts payment-schedule review before GM approval', () => {
    const { quotation } = approvedQuote();
    submitQuotation(quotation.id, 'emp-4');
    expect(() => approveQuotation(quotation.id, 'emp-2')).toThrow('quotes.accountsReviewRequired');
    expect(() => reviewPaymentSchedule(quotation.id, 'emp-2', true)).toThrow('quotes.accountsOnly');
    expect(() => reviewPaymentSchedule(quotation.id, 'emp-13', false)).toThrow('quotes.commentRequired');
    reviewPaymentSchedule(quotation.id, 'emp-13', true);
    expect(quotation.paymentReview).toBe('gmPending');
    expect(approveQuotation(quotation.id, 'emp-2').quotation.paymentReview).toBe('approved');
  });

  it('4. versions variations and applies the GM → Accounts → Sales → customer schedule chain', () => {
    const project = projects[1];
    expect(variationSchema.safeParse({ description: '', costImpact: 0, timeImpactDays: -1 }).success).toBe(false);
    const startValue = project.value;
    // As many installments as the project has: those already billed stay.
    const schedule = project.paymentTerms.map((_, i, all) => ({
      label: { en: `Revised ${i + 1}`, ar: `معدل ${i + 1}` },
      percent: i === all.length - 1 ? 100 - 10 * i : 10
    }));
    const variation = createVariation(
      {
        projectId: project.id,
        description: 'Client change',
        costImpact: 1000,
        timeImpactDays: 2,
        paymentSchedule: schedule
      },
      project.pmId
    );
    expect(
      variationSchema.safeParse({ description: 'Client change', costImpact: '1000', timeImpactDays: '2' }).success
    ).toBe(true);
    updateVariation(
      project.id,
      variation.id,
      {
        projectId: project.id,
        description: 'Client change v2',
        costImpact: 1200,
        timeImpactDays: 3,
        paymentSchedule: schedule
      },
      project.pmId
    );
    expect(variation.history).toHaveLength(1);
    expect(project.value).toBe(startValue);
    expect(() => reviewVariation(project.id, variation.id, 'accounts', true, 'emp-13')).toThrow(
      'projects.variation.wrongStage'
    );
    reviewVariation(project.id, variation.id, 'gm', true, 'emp-2');
    expect(() => reviewVariation(project.id, variation.id, 'accounts', true, 'emp-2')).toThrow(
      'projects.variation.wrongApprover'
    );
    reviewVariation(project.id, variation.id, 'accounts', true, 'emp-13');
    reviewVariation(project.id, variation.id, 'sales', true, 'emp-3');
    expect(() => reviewVariation(project.id, variation.id, 'customer', true, 'emp-3')).toThrow(
      'projects.variation.reasonRequired'
    );
    expect(project.value).toBe(startValue);
    reviewVariation(project.id, variation.id, 'customer', true, 'emp-3', 'Customer email attached');
    expect(variation.status).toBe('approved');
    expect(() =>
      updateVariation(
        project.id,
        variation.id,
        { projectId: project.id, description: 'Late edit', costImpact: 1, timeImpactDays: 0 },
        project.pmId
      )
    ).toThrow('projects.variation.alreadyApproved');
    expect(project.value).toBe(startValue + 1200);
    expect(project.paymentTerms).toEqual(schedule.map((row, i) => ({ ...row, id: `term-${i + 1}` })));
  });

  it('5. normalizes duplicate contact data, links records, and restricts audited overrides', () => {
    const token = unique();
    const input = {
      name: `Duplicate ${token}`,
      contact: 'Owner',
      phone: '+971 050 123 4567',
      email: `DUP-${token}@Example.com`,
      cityId: 'dubai',
      campaignId: 'MKT-002',
      systems: ['masonry'] as const,
      projectType: 'fitout' as const,
      value: 20_000,
      ownerId: 'emp-4'
    };
    const first = captureLead({ ...input, systems: [...input.systems] });
    expect(() =>
      captureLead({
        ...input,
        phone: '00971 (050) 123-4567',
        email: input.email.toLowerCase(),
        systems: [...input.systems]
      })
    ).toThrow(`lead.duplicate:${first.deal.clientId}`);
    const count = clients.length;
    const linked = captureLead({ ...input, systems: [...input.systems], linkClientId: first.deal.clientId });
    expect(linked.deal.clientId).toBe(first.deal.clientId);
    expect(clients).toHaveLength(count);
    expect(() =>
      captureLead({ ...input, systems: [...input.systems], overrideDuplicateReason: 'Approved exception' }, 'emp-4')
    ).toThrow('lead.duplicate.overrideManagerOnly');
    captureLead({ ...input, systems: [...input.systems], overrideDuplicateReason: 'Separate legal entity' }, 'emp-3');
    expect(duplicateLeadAudit[0].reason).toBe('Separate legal entity');
  });

  it('6. enforces exclusive project types and carries the type through to the project', () => {
    const previous = appSettings.allowMixedProjects;
    appSettings.allowMixedProjects = false;
    expect(() =>
      captureLead({
        name: 'Mixed',
        contact: 'Mixed',
        phone: `+97150${unique()}`,
        email: `mixed-${unique()}@example.com`,
        cityId: 'dubai',
        campaignId: 'MKT-001',
        systems: ['masonry', 'concrete'],
        projectType: 'fitout',
        value: 20_000,
        ownerId: 'emp-4'
      })
    ).toThrow('validation.projectTypeSystems');
    const chain = approvedQuote('construction');
    expect([
      chain.lead.projectType,
      chain.deal.projectType,
      chain.survey.projectType,
      chain.boq.projectType,
      chain.quotation.projectType
    ]).toEqual(['construction', 'construction', 'construction', 'construction', 'construction']);
    submitQuotation(chain.quotation.id, 'emp-4');
    reviewPaymentSchedule(chain.quotation.id, 'emp-13', true);
    const contract = approveQuotation(chain.quotation.id, 'emp-2').contract;
    signViaLink(contract.id);
    const invoice = invoices.find((row) => row.contractId === contract.id)!;
    const payment = recordPayment({
      invoiceId: invoice.id,
      amount: invoice.total,
      method: 'bank',
      reference: `TYPE-${unique()}`,
      by: 'emp-13'
    }).payment;
    verifyPayment(payment.id, 'emp-2', demoProof('bank-advice'));
    const handoff = convertToProject(contract.id);
    const project = registerProject({
      handoffId: handoff.id,
      title: handoff.title,
      pmId: 'emp-12',
      engineerId: 'emp-11',
      supervisorId: 'emp-24',
      technicianIds: [],
      consultantId: handoff.consultantId,
      contractorId: handoff.contractorId,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 86_400_000).toISOString()
    });
    expect(project.projectType).toBe('construction');
    appSettings.allowMixedProjects = previous;
  });

  it('7. direct-to-site receipt skips inventory and posts project cost', () => {
    const project = projects[2];
    const po: PurchaseOrder = {
      id: `po-${unique()}`,
      code: `PO-${unique()}`,
      rfqId: 'rfq-test',
      prId: 'pr-test',
      mrId: 'mr-test',
      projectId: project.id,
      supplierId: 'sup-1',
      status: 'approved',
      delivery: 'ordered',
      materialApproval: 'approved',
      currency: project.currency,
      total: 200,
      paymentTerms: { en: 'Cash', ar: 'نقدي' },
      createdAt: new Date().toISOString(),
      eta: new Date().toISOString(),
      lines: [
        {
          id: 'line-1',
          system: project.systems[0],
          name: { en: 'Device', ar: 'جهاز' },
          brand: 'Test',
          model: 'DIRECT-TEST',
          qty: 2,
          unitCost: 100,
          unitPrice: 100,
          received: 0
        }
      ]
    };
    purchaseOrders.unshift(po);
    // Requester, approver and receiver are different people (§10): neither the raiser nor the approver receives.
    po.requestedBy = 'emp-14';
    po.decidedBy = 'emp-46';
    for (const by of ['emp-14', 'emp-46'])
      expect(() =>
        receiveStock({ poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: 'line-1', qty: 1 }], by })
      ).toThrow('proc.rules.ownReceipt');
    setDirectToSite(po.id, true);
    expect(() =>
      receiveStock({ poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: 'line-1', qty: 1 }], by: 'emp-17' })
    ).toThrow('proc.directSite.skipStock');
    expect(directSiteReceiptSchema.safeParse({ lines: [{ lineId: 'line-1', qty: '1' }] }).success).toBe(true);
    expect(() => confirmSiteReceipt(po.id, [{ lineId: 'line-1', qty: 1 }], 'emp-17')).toThrow(
      'proc.directSite.siteTeamOnly'
    );
    const stockBefore = inventory.map((i) => ({ ...i.stock }));
    const posting = confirmSiteReceipt(po.id, [{ lineId: 'line-1', qty: 1 }], project.engineerId);
    expect(inventory.map((i) => ({ ...i.stock }))).toEqual(stockBefore);
    expect(posting).toMatchObject({ projectId: project.id, sourceType: 'directToSite', amount: 95.24 });
  });

  it('8. generates contract codes in CTR-001 format', () => {
    const next = nextCode('contract');
    expect(next).toMatch(/^CTR-\d{3}$/);
    // Seeded contracts use the same format, and a new number never repeats a seeded one.
    expect(contracts.every((c) => /^CTR-\d{3}$/.test(c.code))).toBe(true);
    expect(contracts.some((c) => c.code === next)).toBe(false);
  });

  it('8b. numbers every record type in the proposal format and keeps the case-study codes free', () => {
    const year = new Date().getFullYear();
    expect(clients.every((c) => /^CUS-\d{3}$/.test(c.code))).toBe(true);
    expect(projects.every((p) => /^PRJ-\d{4}-\d{3}$/.test(p.code))).toBe(true);
    expect(nextCode('materialRequest')).toMatch(/^MR-\d{3}$/);
    expect(nextCode('purchaseOrder')).toMatch(/^PO-\d{3}$/);
    expect(nextCode('opportunity')).toMatch(new RegExp(`^OP-${year}-\\d{3}$`));
    expect(nextCode('invoice')).toMatch(new RegExp(`^INV-${year}-\\d{3}$`));
    expect(nextCode('supplier')).toMatch(/^SUP-\d{2,}$/);
    expect(nextCode('task')).toMatch(/^TASK-\d{3}$/);
    expect(nextCode('employee')).toMatch(/^EMP-\d{3}$/);
    // Seeded and new records never take a code the case study carries.
    const reserved = ['CUS-001', 'MR-004', 'MR-005', 'PO-018', 'SUP-06', 'ISS-010', 'HC-001', 'TKT-001'];
    const issued = Array.from({ length: 25 }, () => [
      nextCode('customer'),
      nextCode('materialRequest'),
      nextCode('purchaseOrder'),
      nextCode('supplier'),
      nextCode('stockIssue'),
      nextCode('handover'),
      nextCode('ticket')
    ]).flat();
    expect(issued.filter((code) => reserved.includes(code))).toEqual([]);
    expect(new Set(issued).size).toBe(issued.length);
  });

  it('9. calculates response SLA in configured business hours', () => {
    const config = { start: 8, end: 17, weekdays: [0, 1, 2, 3, 4] };
    expect(addBusinessHours(new Date(2026, 10, 12, 16, 0), 4, config)).toBe(
      new Date(2026, 10, 15, 11, 0).toISOString()
    );
    expect(appSettings.slaHours).toEqual({ critical: 1, high: 4, medium: 9, low: 9 });
  });

  it('10. escalates a task after 3 days with assignee/manager notifications, audit and delay report', () => {
    resetAutomaticAlertsForTests();
    const now = new Date('2026-11-15T12:00:00.000Z');
    const task: TechTask = {
      id: 'task-alert',
      code: 'TASK-ALERT',
      title: { en: 'Late', ar: 'متأخر' },
      projectId: projects[0].id,
      system: projects[0].systems[0],
      assigneeId: projects[0].engineerId,
      priority: 'high',
      status: 'inProgress',
      due: new Date(now.getTime() - 4 * 86_400_000).toISOString()
    };
    const notifications: AppNotification[] = [];
    const project = structuredClone(projects[0]);
    computeAutomaticAlerts({ now, tasks: [task], projects: [project], invoices: [], amcs: [], notifications });
    expect(notifications.map((row) => row.recipientId)).toEqual(expect.arrayContaining([task.assigneeId, 'emp-11']));
    expect(delayReports[0]).toMatchObject({ taskId: task.id, ownerId: task.assigneeId });
    expect(project.events.some((event) => event.actorId === 'system')).toBe(true);
  });

  it('11. reminds Accounts and GM before/on/after due without stopping the project', () => {
    resetAutomaticAlertsForTests();
    const now = new Date('2026-11-15T00:00:00.000Z');
    const invoice: Invoice = {
      id: 'inv-reminder',
      code: 'INV-REMINDER',
      projectId: projects[0].id,
      clientId: projects[0].clientId,
      kind: 'progress',
      label: { en: 'Installment', ar: 'قسط' },
      currency: projects[0].currency,
      net: 100,
      vatRate: 5,
      vat: 5,
      total: 105,
      paid: 0,
      status: 'sent',
      issueDate: now.toISOString(),
      dueDate: new Date(now.getTime() - 6 * 86_400_000).toISOString()
    };
    const status = projects[0].status;
    const notifications: AppNotification[] = [];
    computeAutomaticAlerts({ now, tasks: [], projects, invoices: [invoice], amcs: [], notifications });
    expect(notifications.map((row) => row.recipientId)).toEqual(expect.arrayContaining(['emp-13', 'emp-2']));
    expect(reminderLogs[0]).toMatchObject({ kind: 'installment', days: -6 });
    expect(projects[0].status).toBe(status);
  });

  it('12. creates AMC and warranty alerts at 30, 15 and 7 days', () => {
    resetAutomaticAlertsForTests();
    const now = new Date(2026, 10, 15, 12);
    const term = {
      no: 1,
      startDate: '2026-11-15',
      endDate: '2026-12-15',
      months: 1,
      value: 1000,
      visitsPerYear: 4,
      responseHours: 24,
      partsIncluded: false,
      createdAt: now.toISOString()
    };
    const amc: AmcContract = {
      id: 'amc-alert',
      code: 'AMC-ALERT',
      projectId: projects[0].id,
      clientId: projects[0].clientId,
      coverage: projects[0].systems,
      visitsPerYear: 4,
      responseHours: 24,
      partsIncluded: false,
      value: 1000,
      currency: projects[0].currency,
      startDate: term.startDate,
      endDate: term.endDate,
      terms: [term]
    };
    const project = structuredClone(projects[0]);
    // One calendar month from 1 Nov ends on 30 Nov: 15 days left.
    project.handover = { certificateCode: 'HC-ALERT', warrantyStart: '2026-11-01', warrantyMonths: 1 };
    computeAutomaticAlerts({ now, tasks: [], projects: [project], invoices: [], amcs: [amc], notifications: [] });
    expect(reminderLogs.map((row) => [row.kind, row.days])).toEqual(
      expect.arrayContaining([
        ['amc', 30],
        ['warranty', 15]
      ])
    );
  });

  it('13. minimum stock creates only an idempotent draft purchase request', () => {
    const item = inventory[0];
    const stock = { ...item.stock };
    const min = item.minStock;
    item.stock = { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 0 };
    item.minStock = Math.max(1, min);
    const poCount = purchaseOrders.length;
    ensureMinimumStockDraft(item);
    ensureMinimumStockDraft(item);
    const drafts = purchaseRequests.filter((row) => row.comment === `min-stock:${item.id}`);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].status).toBe('draft');
    expect(purchaseOrders).toHaveLength(poCount);
    expect(materialRequests.some((row) => row.id === drafts[0].mrId)).toBe(true);
    item.stock = stock;
    item.minStock = min;
    expect(costPostings.some((row) => row.sourceCode === drafts[0].code)).toBe(false);
  });
});
