import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AmcContract } from '../../types/backoffice';
import type { Project, Rfq } from '../../types/operations';
import { DocumentError, amcPdf, resetIssuedPdfsForTests, rfqPdf, warrantyCertificatePdf } from './issuedPdf';
import {
  HR_LETTER_KINDS,
  currentTemplate,
  previewDocument,
  resetDocumentTemplatesForTests
} from '../settings/documentTemplates';
import { issueLetter, letterPdf, listLetters, resetHrLettersForTests } from '../hr/hrLetters';
import {
  consentNeeded,
  consentsOf,
  listLegalTexts,
  portalLegal,
  publishLegalText,
  resetLegalTextsForTests,
  withEmailSignature
} from '../settings/legalTexts';
import { mayCall, ruleFor } from '../../lib/accessPolicy';
import { decideChange, resetSensitiveChangesForTests } from '../security/sensitiveChanges';
import { leaveRequests, profileOf } from '../../data/hr';
import {
  approveBoq,
  approveQuotation,
  captureLead,
  completeSurvey,
  convertLead,
  generateQuotation,
  reviewPaymentSchedule,
  submitBoq,
  submitQuotation
} from '../handoff/engine';
import { getSignView, sendSigningLink, signPageByToken } from '../portal/engine';

const failsWith = (run: () => unknown, status: number, message: string) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DocumentError);
    expect([(error as DocumentError).status, (error as DocumentError).message]).toEqual([status, message]);
    return;
  }
  throw new Error('expected an error');
};

beforeEach(() => {
  resetIssuedPdfsForTests();
  resetDocumentTemplatesForTests();
  resetHrLettersForTests();
  resetLegalTextsForTests();
  resetSensitiveChangesForTests();
});

describe('the documents given a place: templates', () => {
  it('start with an empty official text, and the preview prints the terms once set', () => {
    for (const kind of ['rfq', 'amcContract', 'warranty', ...HR_LETTER_KINDS] as const) {
      expect(currentTemplate(kind)).toMatchObject({ version: 0, terms: { en: '', ar: '' } });
      const blank = previewDocument(kind, currentTemplate(kind), { iban: '', bankName: '', swift: '' });
      expect(blank.notes).toEqual([]);
      const set = previewDocument(
        kind,
        { ...currentTemplate(kind), terms: { en: 'Official wording', ar: 'النص الرسمي' } },
        { iban: '', bankName: '', swift: '' }
      );
      expect(set.notes).toEqual([{ en: 'Official wording', ar: 'النص الرسمي' }]);
    }
  });
});

describe('RFQ, AMC contract and warranty certificate PDFs', () => {
  const rfq = { id: 'rfq-t1', code: 'RFQ-001', supplierIds: ['sup-a', 'sup-b'] } as Rfq;

  it('prints an RFQ once per invited supplier, for who reads RFQs', () => {
    const a = rfqPdf(rfq, 'sup-a', 'SUP-01');
    expect(a).toMatchObject({ name: 'RFQ-001 SUP-01.pdf', templateVersion: 0 });
    expect(rfqPdf(rfq, 'sup-a', 'SUP-01')).toBe(a);
    expect(rfqPdf(rfq, 'sup-b')).not.toBe(a);
    failsWith(() => rfqPdf(rfq, 'sup-z'), 404, 'common.notFound');
    expect(mayCall('procurementOfficer', 'procurement', 'rfqPdf', true)).toBe(true);
    expect(mayCall('storekeeper', 'procurement', 'rfqPdf', true)).toBe(false);
  });

  it('prints an AMC contract as a new version on each renewal; Sales by their clients (row scope)', () => {
    const amc = { id: 'amc-t1', code: 'AMC-001', terms: [{}] } as AmcContract;
    expect(amcPdf(amc)).toMatchObject({ name: 'AMC-001 v1.pdf' });
    expect(amcPdf({ ...amc, terms: [{}, {}] } as AmcContract)).toMatchObject({ name: 'AMC-001 v2.pdf' });
    expect(mayCall('salesEngineer', 'service', 'amcPdf', true)).toBe(true);
    expect(mayCall('accountant', 'service', 'amcPdf', true)).toBe(false);
  });

  it('prints the warranty certificate once the handover is signed', () => {
    const project = { id: 'prj-t1', code: 'PRJ-2026-001' } as Project;
    failsWith(() => warrantyCertificatePdf(project), 422, 'documents.notIssued');
    const signed = { ...project, handover: { signedAt: '2026-12-01T10:00:00Z' } } as Project;
    expect(warrantyCertificatePdf(signed)).toMatchObject({ name: 'Warranty PRJ-2026-001.pdf' });
    expect(mayCall('maintenanceManager', 'service', 'warrantyCertificatePdf', true)).toBe(true);
    expect(mayCall('salesEngineer', 'service', 'warrantyCertificatePdf', true)).toBe(false);
  });
});

describe('HR letters', () => {
  const employeeId = leaveRequests[0].employeeId;
  const profile = profileOf(employeeId)!;
  const leaveDate = profile.leaveDate;
  afterEach(() => {
    profile.leaveDate = leaveDate;
  });

  it('are issued by HR only, numbered, kept and listed newest first', () => {
    const { letter, pdf } = issueLetter(employeeId, { kind: 'salaryCertificate', addressee: 'Example Bank' }, 'emp-7');
    expect(letter.code).toMatch(/^HRL-\d{4}-\d{3}$/);
    expect(letter).toMatchObject({ kind: 'salaryCertificate', addressee: 'Example Bank', issuedBy: 'emp-7' });
    expect(letterPdf(letter.id)).toBe(pdf);
    const second = issueLetter(employeeId, { kind: 'experienceLetter' }, 'emp-7').letter;
    expect(listLetters(employeeId).map((l) => l.id)).toEqual([second.id, letter.id]);
    for (const op of ['listLetters', 'letterPdf'])
      expect(ruleFor('hr', op, true)).toMatchObject({ roles: ['hrManager'] });
    expect(ruleFor('hr', 'issueLetter', false)).toMatchObject({ roles: ['hrManager'] });
    expect(mayCall('ceo', 'hr', 'issueLetter', false)).toBe(false);
  });

  it('a warning needs its reason, a leave form one of the employee’s requests, a settlement a last day', () => {
    failsWith(() => issueLetter(employeeId, { kind: 'warningLetter' }, 'emp-7'), 422, 'hr.letters.err.reason');
    expect(issueLetter(employeeId, { kind: 'warningLetter', reason: 'Late arrival' }, 'emp-7').letter.reason).toBe(
      'Late arrival'
    );
    failsWith(() => issueLetter(employeeId, { kind: 'leaveForm' }, 'emp-7'), 422, 'hr.letters.err.leave');
    const other = leaveRequests.find((l) => l.employeeId !== employeeId);
    if (other)
      failsWith(
        () => issueLetter(employeeId, { kind: 'leaveForm', leaveId: other.id }, 'emp-7'),
        422,
        'hr.letters.err.leave'
      );
    expect(issueLetter(employeeId, { kind: 'leaveForm', leaveId: leaveRequests[0].id }, 'emp-7').letter.leaveId).toBe(
      leaveRequests[0].id
    );
    profile.leaveDate = undefined;
    failsWith(() => issueLetter(employeeId, { kind: 'eosSettlement' }, 'emp-7'), 422, 'hr.final.err.noDate');
    profile.leaveDate = '2026-12-31';
    expect(issueLetter(employeeId, { kind: 'eosSettlement' }, 'emp-7').letter.kind).toBe('eosSettlement');
    failsWith(() => issueLetter('emp-nobody', { kind: 'noc' }, 'emp-7'), 404, 'common.notFound');
  });
});

let n = 0;
function draftContract() {
  n += 1;
  const { lead } = captureLead({
    name: `Legal client ${n}`,
    contact: `Legal contact ${n}`,
    phone: `+971 50 222 ${String(1000 + n)}`,
    email: `legal${n}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-002',
    systems: ['masonry'],
    projectType: 'fitout',
    value: 20_000,
    ownerId: 'emp-4'
  });
  const { survey } = convertLead(lead.id);
  const { boq } = completeSurvey(survey.id);
  submitBoq(boq.code);
  approveBoq(boq.code, 'emp-11');
  const q = generateQuotation(boq.code);
  submitQuotation(q.id, 'emp-4');
  reviewPaymentSchedule(q.id, 'emp-13', true);
  return approveQuotation(q.id, 'emp-2').contract;
}

describe('portal Terms of Use and Privacy Policy', () => {
  it('are empty by default: the portal shows nothing and asks no consent', () => {
    expect(portalLegal()).toEqual({});
    expect(consentNeeded('cl-any')).toEqual([]);
    expect(listLegalTexts().map((x) => [x.kind, x.version])).toEqual([
      ['portalTerms', 0],
      ['portalPrivacy', 0],
      ['emailSignature', 0]
    ]);
  });

  it('are versioned; the signing page asks once for the versions in force and records them', () => {
    // Each change waits for the CEO or GM other than its editor (sensitive change legalText).
    const approve = (id?: string) => decideChange(id ?? '', true, 'emp-1', 'ceo');
    approve(publishLegalText('portalTerms', { en: 'Terms v1', ar: 'الشروط 1' }, 'emp-2').pending?.id);
    expect(() => publishLegalText('portalTerms', { en: 'Terms v1', ar: 'الشروط 1' }, 'emp-2')).toThrow(
      'settings.legal.err.unchanged'
    );
    approve(publishLegalText('portalTerms', { en: 'Terms v2', ar: 'الشروط 2' }, 'emp-2').pending?.id);
    expect(portalLegal()).toMatchObject({ terms: { version: 2, text: { en: 'Terms v2' } } });
    expect(portalLegal().privacy).toBeUndefined();
    expect(ruleFor('insights', 'setLegalText', false)).toMatchObject({ roles: ['systemAdmin', 'ceo', 'gm'] });

    const c = draftContract();
    const token = sendSigningLink(c.id, 'emp-4', { otp: false }).path.split('/').pop() ?? '';
    const view = getSignView(token);
    if (view.step !== 'document') throw new Error('expected the document');
    expect(view.session.consent).toEqual([{ kind: 'portalTerms', version: 2 }]);
    const [first, second] = view.session.pages;
    const sign = (pageId: string, acceptLegal?: boolean) =>
      signPageByToken({ token, pageId, signerName: 'Client Name', method: 'typed', acceptLegal, userAgent: 'Test' });
    expect(() => sign(first.id)).toThrow('portal.legal.consentRequired');
    expect(sign(first.id, true).consent).toBeUndefined();
    expect(consentsOf(c.clientId)).toMatchObject([{ kind: 'portalTerms', version: 2, userAgent: 'Test' }]);
    // Accepted once: the next page asks nothing.
    expect(() => sign(second.id)).not.toThrow();
  });
});

describe('email signature', () => {
  it('is added to system emails once set', () => {
    expect(withEmailSignature('Hello')).toBe('Hello');
    publishLegalText('emailSignature', { en: 'Example Team', ar: 'فريق المثال' }, 'emp-1');
    expect(withEmailSignature('Hello')).toBe('Hello\n\n-- \nExample Team\nفريق المثال');
  });
});
