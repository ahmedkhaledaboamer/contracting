import { describe, expect, it } from 'vitest';
import type { GuaranteeInput, GuaranteeView } from '../../types/contracting';
import { guarantees } from '../../data/contracting';
import { deals } from '../../data/deals';
import { projects } from '../../data/projects';
import { addDays, businessToday } from './calendar';
import {
  cancelGuarantee,
  claimGuarantee,
  extendGuarantee,
  listGuarantees,
  listTenders,
  registerGuarantee,
  releaseGuarantee
} from './engine';

const ACCOUNTANT = 'emp-13';
const PM = 'emp-12';
const TM = 'emp-11';
const today = businessToday();
const project = projects.find((p) => p.status !== 'completed')!;

let serial = 0;
const letter = (changes: Partial<GuaranteeInput> = {}): GuaranteeInput => ({
  kind: 'performance',
  bankName: 'Test Bank',
  bankReference: `TB-${(serial += 1)}`,
  beneficiary: 'The client',
  projectId: project.id,
  amount: 100_000,
  issueDate: addDays(today, -30),
  expiryDate: addDays(today, 300),
  marginPercent: 10,
  ...changes
});

describe('registering letters of guarantee', () => {
  it('numbers a new one and shows where it stands', () => {
    const g = registerGuarantee(letter(), ACCOUNTANT);
    expect(g.code).toMatch(/^LG-/);
    expect(g).toMatchObject({
      status: 'active',
      effectiveStatus: 'active',
      daysToExpiry: 300,
      expiringSoon: false,
      margin: 10_000,
      project: { code: project.code }
    });
  });

  it('takes each bank reference once, and a project for every kind but a bid bond', () => {
    registerGuarantee(letter({ bankReference: 'TB-UNIQUE' }), ACCOUNTANT);
    expect(() => registerGuarantee(letter({ bankReference: ' tb-unique ' }), ACCOUNTANT)).toThrow(
      'contracting.lg.err.duplicate'
    );
    expect(() => registerGuarantee(letter({ projectId: undefined }), ACCOUNTANT)).toThrow('contracting.lg.err.project');
    expect(() => registerGuarantee(letter({ projectId: 'prj-missing' }), ACCOUNTANT)).toThrow('Project not found');
  });

  it('ties a bid bond to an open tender, offered from the open opportunities', () => {
    const tenders = listTenders();
    expect(tenders.length).toBeGreaterThan(0);
    const open = new Set(['quotePrep', 'quoteSent', 'negotiation']);
    expect(tenders.every((d) => open.has(deals.find((x) => x.id === d.id)!.stage))).toBe(true);
    const bid = registerGuarantee(
      letter({ kind: 'bidBond', projectId: undefined, dealId: tenders[0].id, amount: 20_000 }),
      ACCOUNTANT
    );
    expect(bid.deal).toEqual({ code: tenders[0].code, title: tenders[0].title });
    expect(() => registerGuarantee(letter({ kind: 'bidBond', dealId: 'dl-missing' }), ACCOUNTANT)).toThrow(
      'Opportunity not found'
    );
  });
});

describe('keeping a guarantee up to date', () => {
  let g: GuaranteeView;

  it('extends it to a later expiry and keeps the amendment', () => {
    g = registerGuarantee(letter({ expiryDate: addDays(today, 10) }), ACCOUNTANT);
    expect(g.expiringSoon).toBe(true);
    expect(() => extendGuarantee({ id: g.id, expiryDate: addDays(today, 10) }, ACCOUNTANT)).toThrow(
      'contracting.lg.err.extension'
    );
    g = extendGuarantee({ id: g.id, expiryDate: addDays(today, 100), note: 'Works extended' }, ACCOUNTANT);
    expect(g.expiringSoon).toBe(false);
    expect(g.extensions).toEqual([
      expect.objectContaining({
        from: addDays(today, 10),
        to: addDays(today, 100),
        by: ACCOUNTANT,
        note: 'Works extended'
      })
    ]);
  });

  it('records a claim while it is valid, up to its amount, and then nothing more', () => {
    expect(() => claimGuarantee({ id: g.id, amount: 100_001, date: today }, ACCOUNTANT)).toThrow(
      'contracting.lg.err.claimAmount'
    );
    g = claimGuarantee({ id: g.id, amount: 35_000, date: today, note: 'Delay penalties' }, ACCOUNTANT);
    expect(g).toMatchObject({ status: 'claimed', effectiveStatus: 'claimed', claim: { amount: 35_000, date: today } });
    expect(() => releaseGuarantee({ id: g.id, date: today }, ACCOUNTANT)).toThrow('contracting.lg.err.notActive');
  });

  it('releases one past its expiry, and cancels another with the reason', () => {
    const lapsed = registerGuarantee(
      letter({ issueDate: addDays(today, -200), expiryDate: addDays(today, -5) }),
      ACCOUNTANT
    );
    expect(lapsed.effectiveStatus).toBe('expired');
    expect(() => claimGuarantee({ id: lapsed.id, amount: 1_000, date: today }, ACCOUNTANT)).toThrow(
      'contracting.lg.err.claimExpired'
    );
    expect(releaseGuarantee({ id: lapsed.id, date: today }, ACCOUNTANT)).toMatchObject({
      status: 'released',
      release: { date: today, by: ACCOUNTANT }
    });
    const wrong = registerGuarantee(letter(), ACCOUNTANT);
    expect(() => cancelGuarantee({ id: wrong.id, reason: 'no' }, ACCOUNTANT)).toThrow('contracting.lg.err.reason');
    expect(cancelGuarantee({ id: wrong.id, reason: 'Registered twice' }, ACCOUNTANT)).toMatchObject({
      status: 'cancelled',
      cancellation: { reason: 'Registered twice' }
    });
  });

  it('shows a Project Manager the guarantees of his projects only', () => {
    const mine = listGuarantees(PM);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((x) => x.projectId && projects.find((p) => p.id === x.projectId)?.pmId === PM)).toBe(true);
    expect(listGuarantees(TM).some((x) => x.kind === 'bidBond')).toBe(true);
  });
});

describe('the demo letters of guarantee', () => {
  const seeded = guarantees.filter((g) => g.createdBy === ACCOUNTANT && g.bankName !== 'Test Bank');
  const views = () => listGuarantees(ACCOUNTANT).filter((g) => seeded.some((s) => s.id === g.id));

  it('cover each kind, with one running out within the month and one released', () => {
    expect(seeded.length).toBeGreaterThanOrEqual(5);
    expect(new Set(seeded.map((g) => g.kind))).toEqual(
      new Set(['performance', 'advancePayment', 'bidBond', 'retention'])
    );
    const expiring = views().filter((g) => g.expiringSoon);
    expect(expiring.length).toBeGreaterThan(0);
    expect(expiring.some((g) => g.extensions.length > 0)).toBe(true);
    expect(seeded.some((g) => g.status === 'released' && g.release)).toBe(true);
  });
});
