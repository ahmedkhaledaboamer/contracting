import { afterEach, describe, expect, it } from 'vitest';
import type { IpcUpdateInput, IpcView } from '../../types/contracting';
import { paymentCertificates } from '../../data/contracting';
import { invoices } from '../../data/finance';
import { projects } from '../../data/projects';
import { clientById } from '../../data/clients';
import { round2 } from '../../utils/money';
import { createInvoice, decideInvoice } from '../backoffice/engine';
import { boqBillingStatus } from '../finance/boqBilling';
import { invoiceBlock } from '../finance/creditControl';
import { termIdOf, termKind } from '../finance/installments';
import { addDays, businessToday } from './calendar';
import { defaultRecoveryPercent, ipcLineFigures, projectAdvance } from './ipc';
import {
  certificateTerms,
  certifyIpc,
  createIpc,
  invoiceIpc,
  listIpcs,
  openTerms,
  rejectIpc,
  reopenIpc,
  submitIpc,
  updateIpc
} from './engine';

const PM = 'emp-12';
const TM = 'emp-11';
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const today = businessToday();

// A project of the Project Manager's with a BOQ, something left to bill and no certificate yet.
const seeded = new Set(paymentCertificates.map((c) => c.projectId));
const project = projects.find(
  (p) => p.pmId === PM && p.boqItems.length > 1 && openTerms(p).size > 0 && !seeded.has(p.id)
)!;
const rows = boqBillingStatus(project, []);
/** Every line measured at a share of its approved quantity. */
const measured = (share: number): IpcUpdateInput['lines'] =>
  rows.map((r) => ({ boqItemId: r.id, cumulativeQty: round2(r.approvedQty * share) }));
const save = (ipc: IpcView, changes: Partial<IpcUpdateInput>, actorId = PM) =>
  updateIpc(
    {
      id: ipc.id,
      periodFrom: ipc.periodFrom,
      periodTo: ipc.periodTo,
      retentionPercent: ipc.retentionPercent,
      advanceRecoveryPercent: ipc.advanceRecoveryPercent,
      lines: ipc.lines.map((l) => ({ boqItemId: l.boqItemId, cumulativeQty: l.cumulativeQty })),
      deductions: ipc.deductions,
      ...changes
    },
    actorId
  );

let first: IpcView;
let second: IpcView;

describe('payment certificates (IPC)', () => {
  const pmId = project.pmId;
  afterEach(() => {
    project.pmId = pmId;
  });

  it('opens a draft on the BOQ with 10% retention and the advance recovered by completion', () => {
    expect(project).toBeDefined();
    first = createIpc({ projectId: project.id, periodFrom: addDays(today, -40), periodTo: addDays(today, -10) }, PM);
    expect(first).toMatchObject({ status: 'draft', number: 1, retentionPercent: 10, makers: [PM] });
    expect(first.code).toMatch(/^IPC-/);
    expect(first.lines.map((l) => l.boqItemId)).toEqual(project.boqItems.map((b) => b.id));
    expect(first.lines.every((l) => l.previousQty === 0 && l.previousAmount === 0)).toBe(true);
    const advance = projectAdvance(project.value, project.paymentTerms);
    expect(first.advanceAmount).toBe(advance);
    expect(first.advanceRecoveryPercent).toBe(defaultRecoveryPercent(advance, project.value));
    // One open certificate per project.
    expect(() => createIpc({ projectId: project.id, periodFrom: today, periodTo: today }, PM)).toThrow(
      'contracting.ipc.err.openExists'
    );
  });

  it('keeps measured quantities between what was certified and what is approved', () => {
    const over = measured(0.1);
    over[0] = { ...over[0], cumulativeQty: rows[0].approvedQty + 1 };
    expect(() => save(first, { lines: over })).toThrow('contracting.ipc.err.overApproved');
    expect(() => save(first, { lines: [{ boqItemId: 'nope', cumulativeQty: 1 }] })).toThrow('validation.invalid');
    expect(() => save(first, { periodTo: addDays(first.periodFrom, -1) })).toThrow('contracting.ipc.err.period');
    expect(() => save(first, { retentionPercent: 120 })).toThrow('contracting.ipc.err.percent');
    expect(() => save(first, { deductions: [{ label: ' ', amount: 50 }] })).toThrow('contracting.ipc.err.deduction');

    first = save(first, { lines: measured(0.1) });
    const gross = round2(first.lines.reduce((s, l) => s + ipcLineFigures(l).cumulativeAmount, 0));
    expect(first.figures.grossCumulative).toBe(gross);
    expect(first.figures.retentionThis).toBe(round2(gross * 0.1));
    expect(first.history.map((h) => h.action)).toEqual(['created', 'edited']);
  });

  it('lets a Project Manager work only on the projects he manages', () => {
    project.pmId = 'emp-999';
    expect(() => save(first, {})).toThrow('contracting.err.notYourProject');
    expect(listIpcs(PM).some((c) => c.id === first.id)).toBe(false);
    expect(listIpcs(TM).some((c) => c.id === first.id)).toBe(true);
    project.pmId = pmId;
    expect(listIpcs(PM).some((c) => c.id === first.id)).toBe(true);
  });

  it('submits only a certificate that claims something, and freezes it', () => {
    first = save(first, { lines: measured(0) });
    expect(() => submitIpc(first.id, PM)).toThrow('contracting.ipc.err.nothingDue');
    first = save(first, { lines: measured(0.1) });
    first = submitIpc(first.id, PM);
    expect(first.status).toBe('submitted');
    expect(first.figures.due).toBeGreaterThan(0);
    expect(() => save(first, { lines: measured(0.2) })).toThrow('contracting.ipc.err.status');
  });

  it("records the consultant's certificate by someone who did not prepare it", () => {
    const due = first.figures.due;
    const certify = (changes: object, actorId = TM) =>
      certifyIpc(
        { id: first.id, consultantReference: 'PC-01', certifiedNet: due - 100, certifiedOn: today, ...changes },
        actorId
      );
    expect(() => certify({}, PM)).toThrow('contracting.ipc.err.own');
    expect(() => certify({ consultantReference: ' ' })).toThrow('contracting.ipc.err.reference');
    expect(() => certify({ certifiedOn: addDays(today, 1) })).toThrow('contracting.ipc.err.certifiedOn');
    expect(() => certify({ certifiedOn: addDays(today, -1) })).toThrow('contracting.ipc.err.certifiedOn');
    expect(() => certify({ certifiedNet: due + 1 })).toThrow('contracting.ipc.err.certifiedAmount');
    expect(() => certify({ certifiedNet: 0 })).toThrow('contracting.ipc.err.certifiedAmount');
    first = certify({});
    expect(first).toMatchObject({ status: 'certified', certifiedNet: round2(due - 100), certifiedBy: TM });
  });

  it('starts the next certificate where the certified one ended and claims the cut again', () => {
    expect(() =>
      createIpc({ projectId: project.id, periodFrom: first.periodTo, periodTo: addDays(today, -1) }, PM)
    ).toThrow('contracting.ipc.err.periodOverlap');
    second = createIpc({ projectId: project.id, periodFrom: addDays(first.periodTo, 1), periodTo: today }, PM);
    expect(second.number).toBe(2);
    expect(second.lines.map((l) => l.previousQty)).toEqual(first.lines.map((l) => l.cumulativeQty));
    expect(second.carry).toEqual({
      retention: first.figures.retentionCumulative,
      advanceRecovery: first.figures.advanceCumulative,
      uncertified: 100
    });
    expect(second.figures.carried).toBe(100);
    expect(() => save(second, { lines: measured(0.05) })).toThrow('contracting.ipc.err.belowPrevious');
    second = save(second, { lines: measured(0.2) });
    expect(second.figures.grossPrevious).toBe(first.figures.grossCumulative);
    expect(second.figures.due).toBe(round2(second.figures.net + 100));
  });

  it('reopens a returned certificate as a draft', () => {
    second = submitIpc(second.id, PM);
    expect(() => rejectIpc(second.id, 'no', TM)).toThrow('contracting.ipc.err.reason');
    expect(() => rejectIpc(second.id, 'Line 2 not measured', PM)).toThrow('contracting.ipc.err.own');
    second = rejectIpc(second.id, 'Line 2 not measured', TM);
    expect(second).toMatchObject({ status: 'rejected', rejectionReason: 'Line 2 not measured' });
    second = reopenIpc(second.id, PM);
    expect(second.status).toBe('draft');
    expect(second.rejectionReason).toBeUndefined();
    expect(second.history[second.history.length - 1].action).toBe('reopened');
  });

  it('has Accounts invoice the certified amount, again if the invoice is rejected', () => {
    expect(() => invoiceIpc(second.id, ACCOUNTANT)).toThrow('contracting.ipc.err.status');
    first = invoiceIpc(first.id, ACCOUNTANT);
    expect(first.invoices).toHaveLength(1);
    const invoice = invoices.find((i) => i.id === first.invoices[0].id)!;
    expect(invoice).toMatchObject({ projectId: project.id, net: first.certifiedNet, status: 'pendingApproval' });
    expect(invoice.label.en).toContain(first.code);
    expect(first).toMatchObject({ status: 'invoiced', uninvoiced: 0 });
    expect(() => invoiceIpc(first.id, ACCOUNTANT)).toThrow('contracting.ipc.err.status');

    decideInvoice(invoice.id, false, GM);
    first = invoiceIpc(first.id, ACCOUNTANT);
    expect(first.invoices.map((i) => i.status)).toEqual(['rejected', 'pendingApproval']);
    expect(first.invoices[1].net).toBe(first.certifiedNet);
    expect(first.uninvoiced).toBe(0);
  });
});

describe('the demo payment certificates', () => {
  const demo = paymentCertificates.filter((c) => c.projectId !== project.id);

  it('show every stage, numbered within their project', () => {
    expect(new Set(demo.map((c) => c.status))).toEqual(new Set(['draft', 'submitted', 'certified', 'invoiced']));
    for (const id of new Set(demo.map((c) => c.projectId))) {
      const numbers = demo.filter((c) => c.projectId === id).map((c) => c.number);
      expect(numbers.sort()).toEqual(numbers.map((_, i) => i + 1));
    }
    const invoiced = demo.find((c) => c.status === 'invoiced')!;
    const billed = invoices.filter((i) => invoiced.invoiceIds?.includes(i.id));
    expect(billed.length).toBeGreaterThan(0);
    expect(billed.every((i) => i.status !== 'pendingApproval')).toBe(true);
  });

  it('claim again what the consultant cut from the first one', () => {
    const [one, two] = demo
      .filter((c) => c.status === 'invoiced' || c.status === 'certified')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    expect(two.carry.uncertified).toBeGreaterThan(0);
    expect(two.periodFrom > one.periodTo).toBe(true);
  });
});

describe('invoicing a certificate against the payment schedule', () => {
  const taken = new Set([...paymentCertificates.map((c) => c.projectId), project.id]);
  // Another project with a BOQ, two installments open after the advance, and a client that may be invoiced.
  const other = projects.find(
    (p) =>
      !taken.has(p.id) &&
      p.boqItems.length > 1 &&
      certificateTerms(p).length >= 2 &&
      invoiceBlock(clientById[p.clientId], invoices, p.value).length === 0
  )!;
  const lines = (share: number): IpcUpdateInput['lines'] =>
    boqBillingStatus(other, []).map((r) => ({ boqItemId: r.id, cumulativeQty: round2(r.approvedQty * share) }));
  /** A certificate of the other project measured at a share of its BOQ, submitted and certified as claimed. */
  function certified(periodFrom: string, periodTo: string, share: number) {
    const draft = createIpc({ projectId: other.id, periodFrom, periodTo }, other.pmId);
    const { retentionPercent, advanceRecoveryPercent } = draft;
    updateIpc(
      {
        id: draft.id,
        periodFrom,
        periodTo,
        retentionPercent,
        advanceRecoveryPercent,
        lines: lines(share),
        deductions: []
      },
      other.pmId
    );
    const sent = submitIpc(draft.id, other.pmId);
    return certifyIpc(
      { id: draft.id, consultantReference: `PC-${sent.number}`, certifiedNet: sent.figures.due, certifiedOn: today },
      TM
    );
  }

  it('never goes on the advance installment', () => {
    expect(other).toBeDefined();
    // The same schedule with nothing invoiced yet: every installment is open, and the advance is left out.
    const fresh = { ...other, id: 'prj-nothing-invoiced' };
    const indexes = certificateTerms(fresh).map(([index]) => index);
    expect(indexes).not.toContain(0);
    expect(indexes).toEqual(
      other.paymentTerms.map((_, i) => i).filter((i) => termKind(other.paymentTerms, i) !== 'advance')
    );
  });

  it('puts what the first open installment cannot take on the next one, one invoice each', () => {
    const [[firstIndex, firstTerm], [nextIndex]] = certificateTerms(other);
    // Earlier billing leaves 1,000 on the first installment a certificate goes on.
    createInvoice(
      { projectId: other.id, termIndex: firstIndex, basis: 'amount', amount: round2(firstTerm.net - 1000) },
      ACCOUNTANT
    );
    let ipc = certified(addDays(today, -60), addDays(today, -30), 0.3);
    expect(ipc.certifiedNet).toBeGreaterThan(1000);
    ipc = invoiceIpc(ipc.id, ACCOUNTANT);
    const raised = ipc.invoices.map((v) => invoices.find((i) => i.id === v.id)!);
    expect(raised.map((i) => i.termId)).toEqual([
      termIdOf(other.paymentTerms[firstIndex], firstIndex),
      termIdOf(other.paymentTerms[nextIndex], nextIndex)
    ]);
    expect(raised.map((i) => i.net)).toEqual([1000, round2((ipc.certifiedNet ?? 0) - 1000)]);
    expect(raised.every((i) => i.label.en.includes(ipc.code))).toBe(true);
    expect(ipc).toMatchObject({ status: 'invoiced', uninvoiced: 0 });
    expect(ipc.history[ipc.history.length - 1]).toMatchObject({
      action: 'invoiced',
      note: `${raised[0].code}, ${raised[1].code}`
    });

    // A rejected part gives its amount back, and only that is invoiced again.
    decideInvoice(raised[1].id, false, GM);
    expect(listIpcs(ACCOUNTANT).find((c) => c.id === ipc.id)?.uninvoiced).toBe(raised[1].net);
    ipc = invoiceIpc(ipc.id, ACCOUNTANT);
    expect(ipc.invoices).toHaveLength(3);
    expect(ipc.invoices[2].net).toBe(raised[1].net);
    expect(ipc.uninvoiced).toBe(0);
  });

  it('refuses an amount the schedule has no room left for', () => {
    // Everything left on the schedule is billed down to 10.
    const terms = certificateTerms(other);
    terms.forEach(([termIndex, term], k) => {
      const amount = round2(k === terms.length - 1 ? term.net - 10 : term.net);
      if (amount >= 0.01) createInvoice({ projectId: other.id, termIndex, basis: 'amount', amount }, ACCOUNTANT);
    });
    const ipc = certified(addDays(today, -29), addDays(today, -1), 0.6);
    expect(ipc.certifiedNet).toBeGreaterThan(10);
    expect(() => invoiceIpc(ipc.id, ACCOUNTANT)).toThrow('contracting.ipc.err.overSchedule');
    expect(listIpcs(ACCOUNTANT).find((c) => c.id === ipc.id)).toMatchObject({ status: 'certified', invoices: [] });
  });
});
