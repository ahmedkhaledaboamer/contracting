import { describe, expect, it } from 'vitest';
import { hrMock } from '../../mocks/backofficeMock';
import { MockHttpError } from '../../mocks/createHandlers';
import { getRole } from '../../lib/permissions';
import { documentSchema } from './schemas';
import { documentExpiryAlerts, documentNeedsExpiry } from './complianceEngine';
import { employeeDocumentAlerts } from './documentAlerts';
import { documentExpiryRows } from './hrReports';
import type { EmployeeDocument, PaymentProof } from '../../types/backoffice';

const HR = { actorId: getRole('hrManager').userId };
const scan: PaymentProof = {
  name: 'offer.pdf',
  type: 'application/pdf',
  size: 10,
  dataUrl: 'data:application/pdf;base64,AAAA'
};

describe('employment offer letter (a document with no expiry)', () => {
  it('needs no expiry, while every other kind still does', () => {
    expect(documentNeedsExpiry('offerLetter')).toBe(false);
    expect(documentNeedsExpiry('passport')).toBe(true);
    const base = { employeeId: 'emp-4', number: '0015/HR-10-26', expiry: '', file: JSON.stringify(scan) };
    expect(documentSchema(true).safeParse({ ...base, kind: 'offerLetter' }).success).toBe(true);
    const passport = documentSchema(true).safeParse({ ...base, kind: 'passport' });
    expect(passport.success).toBe(false);
    expect(passport.error?.issues[0]).toMatchObject({ path: ['expiry'], message: 'validation.required' });
    expect(documentSchema(true).safeParse({ ...base, kind: 'passport', expiry: '2030-01-01' }).success).toBe(true);
  });

  it('the mock saves an offer letter without expiry and refuses a passport without one', async () => {
    const offer = await hrMock.saveDocument(
      { employeeId: 'emp-4', kind: 'offerLetter', number: '0015/HR-10-26', file: scan },
      HR
    );
    expect(offer.expiry).toBeUndefined();
    let refused: unknown;
    try {
      await hrMock.saveDocument({ employeeId: 'emp-4', kind: 'passport', number: 'P-1', file: scan }, HR);
    } catch (error) {
      refused = error;
    }
    expect(refused).toBeInstanceOf(MockHttpError);
    expect((refused as MockHttpError).fieldErrors).toEqual({ expiry: 'validation.required' });
  });

  it('raises no expiry alert and stays out of the expiry report', () => {
    const offer: EmployeeDocument = {
      id: 'doc-offer',
      employeeId: 'emp-4',
      kind: 'offerLetter',
      number: '0015/HR-10-26'
    };
    const now = new Date('2026-12-12T06:00:00Z');
    expect(documentExpiryAlerts([offer], now)).toEqual([]);
    expect(employeeDocumentAlerts([offer], now, () => undefined)).toEqual([]);
    expect(documentExpiryRows([offer], now)).toEqual([]);
  });
});
