import { describe, expect, it } from 'vitest';
import type { SubcontractorInput, SubcontractView, SubcontractCertificateView } from '../../types/contracting';
import { subcontractCertificates, subcontractors, subcontracts } from '../../data/contracting';
import { bills } from '../../data/finance';
import { projects } from '../../data/projects';
import { suppliers } from '../../data/suppliers';
import { addDays, businessToday } from './calendar';
import {
  approveSubcontractCertificate,
  billSubcontractCertificate,
  createSubcontract,
  createSubcontractCertificate,
  createSubcontractor,
  listSubcontractCertificates,
  listSubcontracts,
  rejectSubcontractCertificate,
  setSubcontractStatus,
  updateSubcontract,
  updateSubcontractCertificate,
  updateSubcontractor
} from './engine';

const PM = 'emp-12';
const TM = 'emp-11';
const PROCUREMENT = 'emp-46';
const ACCOUNTANT = 'emp-13';
const today = businessToday();

const project = projects.find((p) => p.pmId === PM && p.status !== 'completed')!;
const aedSupplier = suppliers.find((s) => s.status === 'active' && (s.currency ?? 'AED') === 'AED');
const foreignSupplier = suppliers.find((s) => (s.currency ?? 'AED') !== 'AED');

const firm = (changes: Partial<SubcontractorInput> = {}): SubcontractorInput => ({
  name: { en: 'Test Blockwork LLC', ar: 'شركة اختبار للبلوك' },
  trades: ['masonry'],
  contactPerson: 'Site manager',
  phone: '+971 50 000 0000',
  email: 'test@example.ae',
  licenceNo: 'CN-0000001',
  licenceExpiry: addDays(today, 200),
  insuranceExpiry: addDays(today, 200),
  rating: 4,
  status: 'active',
  ...changes
});

let agreement: SubcontractView;
let first: SubcontractCertificateView;

describe('subcontractors and agreements', () => {
  const blockwork = createSubcontractor(firm(), PROCUREMENT);

  it('registers a subcontractor with a unique licence and an AED supplier account', () => {
    expect(blockwork.code).toMatch(/^SBC-/);
    expect(() => createSubcontractor(firm({ licenceNo: 'cn-0000001' }), PROCUREMENT)).toThrow(
      'contracting.sub.err.duplicateLicence'
    );
    if (foreignSupplier)
      expect(() => updateSubcontractor({ id: blockwork.id, ...firm({ supplierId: foreignSupplier.id }) }, PM)).toThrow(
        'contracting.sub.err.supplier'
      );
    expect(() => createSubcontractor(firm({ licenceNo: 'CN-2', rating: 0 }), PROCUREMENT)).toThrow(
      'contracting.sub.err.rating'
    );
  });

  it('drafts an agreement, changes it only while a draft, and signs it', () => {
    const terms = {
      subcontractorId: blockwork.id,
      projectId: project.id,
      scope: 'Blockwork to all floors',
      trades: ['masonry' as const],
      value: 100_000,
      retentionPercent: 10,
      advancePercent: 10,
      startDate: today,
      endDate: addDays(today, 120)
    };
    agreement = createSubcontract(terms, PM);
    expect(agreement).toMatchObject({ status: 'draft', certified: 0, retentionHeld: 0 });
    expect(agreement.code).toMatch(/^SCT-/);
    expect(() =>
      createSubcontractCertificate(
        { agreementId: agreement.id, periodEnd: today, basis: 'amount', cumulative: 1, backCharges: 0 },
        PM
      )
    ).toThrow('contracting.spc.err.agreementNotActive');
    agreement = updateSubcontract({ id: agreement.id, ...terms, value: 120_000 }, PM);
    expect(agreement.value).toBe(120_000);
    expect(() => setSubcontractStatus({ id: agreement.id, status: 'completed' }, PM)).toThrow(
      'contracting.sct.err.status'
    );
    agreement = setSubcontractStatus({ id: agreement.id, status: 'active' }, PM);
    expect(agreement.status).toBe('active');
    expect(() => updateSubcontract({ id: agreement.id, ...terms }, PM)).toThrow('contracting.sct.err.notDraft');
  });

  it('signs nothing with a subcontractor whose papers expired, or one made inactive', () => {
    const lapsed = createSubcontractor(
      firm({ licenceNo: 'CN-0000003', insuranceExpiry: addDays(today, -1) }),
      PROCUREMENT
    );
    const draft = createSubcontract(
      {
        subcontractorId: lapsed.id,
        projectId: project.id,
        scope: 'Blockwork, phase 2',
        trades: ['masonry'],
        value: 10_000,
        retentionPercent: 10,
        advancePercent: 0,
        startDate: today,
        endDate: addDays(today, 30)
      },
      PM
    );
    expect(() => setSubcontractStatus({ id: draft.id, status: 'active' }, PM)).toThrow('contracting.sct.err.documents');
    updateSubcontractor({ id: lapsed.id, ...firm({ licenceNo: 'CN-0000003', status: 'inactive' }) }, PM);
    expect(() => setSubcontractStatus({ id: draft.id, status: 'active' }, PM)).toThrow('contracting.sct.err.inactive');
  });

  it('keeps a Project Manager to the projects he manages', () => {
    const pmId = project.pmId;
    project.pmId = 'emp-999';
    try {
      expect(listSubcontracts(PM).some((a) => a.id === agreement.id)).toBe(false);
      expect(() => setSubcontractStatus({ id: agreement.id, status: 'completed' }, PM)).toThrow(
        'contracting.err.notYourProject'
      );
      expect(listSubcontracts(TM).some((a) => a.id === agreement.id)).toBe(true);
    } finally {
      project.pmId = pmId;
    }
  });
});

describe('subcontractor certificates', () => {
  it('values the work to date against the agreement, one draft at a time', () => {
    first = createSubcontractCertificate(
      { agreementId: agreement.id, periodEnd: addDays(today, -1), basis: 'percent', cumulative: 25, backCharges: 0 },
      PM
    );
    expect(first).toMatchObject({ number: 1, status: 'draft', agreementValue: 120_000, vatRate: 5 });
    expect(first.figures).toMatchObject({ cumulativeAmount: 30_000, retentionThis: 3_000, advanceThis: 3_000 });
    expect(first.figures.net).toBe(24_000);
    expect(first.figures.total).toBe(25_200);
    expect(() =>
      createSubcontractCertificate(
        { agreementId: agreement.id, periodEnd: today, basis: 'amount', cumulative: 1, backCharges: 0 },
        PM
      )
    ).toThrow('contracting.spc.err.openExists');
    expect(() =>
      updateSubcontractCertificate(
        { id: first.id, periodEnd: first.periodEnd, basis: 'amount', cumulative: 120_001, backCharges: 0 },
        PM
      )
    ).toThrow('contracting.spc.err.overValue');
    expect(() =>
      updateSubcontractCertificate(
        { id: first.id, periodEnd: first.periodEnd, basis: 'percent', cumulative: 25, backCharges: 500 },
        PM
      )
    ).toThrow('contracting.spc.err.backChargeNote');
  });

  it('is approved by someone who did not prepare it, and closes the agreement to changes meanwhile', () => {
    expect(() => setSubcontractStatus({ id: agreement.id, status: 'completed' }, TM)).toThrow(
      'contracting.sct.err.openCertificate'
    );
    expect(() => approveSubcontractCertificate(first.id, PM)).toThrow('contracting.spc.err.own');
    first = approveSubcontractCertificate(first.id, TM);
    expect(first).toMatchObject({ status: 'approved', approvedBy: TM });
    expect(listSubcontracts(TM).find((a) => a.id === agreement.id)).toMatchObject({
      certified: 30_000,
      retentionHeld: 3_000
    });
  });

  it('starts the next one from the approved one, after its period', () => {
    expect(() =>
      createSubcontractCertificate(
        { agreementId: agreement.id, periodEnd: first.periodEnd, basis: 'percent', cumulative: 50, backCharges: 0 },
        PM
      )
    ).toThrow('contracting.spc.err.periodOverlap');
    expect(() =>
      createSubcontractCertificate(
        { agreementId: agreement.id, periodEnd: today, basis: 'percent', cumulative: 20, backCharges: 0 },
        PM
      )
    ).toThrow('contracting.spc.err.belowPrevious');
    const second = createSubcontractCertificate(
      {
        agreementId: agreement.id,
        periodEnd: today,
        basis: 'percent',
        cumulative: 50,
        backCharges: 1_000,
        backChargeNote: 'Cleaning after the trade'
      },
      PM
    );
    expect(second.number).toBe(2);
    expect(second.previous).toEqual({ amount: 30_000, retention: 3_000, advanceRecovery: 3_000 });
    expect(second.figures.thisAmount).toBe(30_000);
    // 30,000 − 3,000 retention − 3,000 advance − 1,000 back-charges
    expect(second.figures.net).toBe(23_000);
    expect(() => rejectSubcontractCertificate(second.id, 'no', TM)).toThrow('contracting.spc.err.reason');
    const rejected = rejectSubcontractCertificate(second.id, 'Back-charge not agreed', TM);
    expect(rejected.status).toBe('rejected');
    // The replacement takes its number.
    const again = createSubcontractCertificate(
      { agreementId: agreement.id, periodEnd: today, basis: 'percent', cumulative: 50, backCharges: 0 },
      PM
    );
    expect(again.number).toBe(2);
  });

  it('is billed by Accounts on the supplier account, once', () => {
    expect(() => billSubcontractCertificate(first.id, ACCOUNTANT)).toThrow('contracting.spc.err.noSupplier');
    if (!aedSupplier) return;
    const blockwork = subcontractors.find((s) => s.id === agreement.subcontractorId)!;
    updateSubcontractor({ ...blockwork, supplierId: aedSupplier.id }, PROCUREMENT);
    first = billSubcontractCertificate(first.id, ACCOUNTANT);
    const bill = bills.find((b) => b.id === first.billId)!;
    expect(bill).toMatchObject({
      supplierId: aedSupplier.id,
      projectId: project.id,
      amount: 25_200,
      invoiceNo: first.code
    });
    expect(first).toMatchObject({ status: 'billed', bill: { code: bill.code } });
    expect(() => billSubcontractCertificate(first.id, ACCOUNTANT)).toThrow('contracting.spc.err.status');
  });
});

describe('the demo subcontracting records', () => {
  const demo = (ids: string[]) => subcontractCertificates.filter((c) => ids.includes(c.agreementId));
  const seeded = subcontracts.filter((a) => a.createdBy !== PM || a.history.length > 0);

  it('register five firms, with papers running out soon', () => {
    expect(subcontractors.filter((s) => s.createdBy === PROCUREMENT).length).toBeGreaterThanOrEqual(5);
    expect(subcontractors.some((s) => s.licenceExpiry <= addDays(today, 30) && s.licenceExpiry >= today)).toBe(true);
  });

  it('show agreements and certificates at every stage', () => {
    expect(new Set(seeded.map((a) => a.status))).toEqual(new Set(['draft', 'active']));
    const statuses = new Set(demo(seeded.map((a) => a.id)).map((c) => c.status));
    for (const status of ['draft', 'approved', 'billed', 'rejected']) expect(statuses.has(status as never)).toBe(true);
    expect(listSubcontractCertificates(TM).some((c) => c.status === 'billed' && c.bill)).toBe(true);
  });
});
