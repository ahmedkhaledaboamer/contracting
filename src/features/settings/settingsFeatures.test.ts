import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultFeatures, featureIds, integrationFeature } from '../../config/settingsDefaults';
import { featureToggles } from '../../data/settings';
import { clientById } from '../../data/clients';
import { invoices } from '../../data/finance';
import { requireFeature } from '../../mocks/features';
import { opsSettingsMock } from '../../mocks/opsSettingsMock';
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
import { hireEmployee } from '../backoffice/engine';
import { updateClient } from '../clients/engine';
import {
  completeSigningByToken,
  getPaySession,
  getSignView,
  sendOtp,
  sendSigningLink,
  signPageByToken
} from '../portal/engine';
import { installmentReminderMessage } from './engine';

/**
 * Settings › Features: what the approved requirements (handover 2026-12) keep off until the client decides. The other
 * tests run with every feature on (src/test/setup.ts); these turn them off as shipped and check the fallbacks.
 */
const ctx = { actorId: 'emp-1' } as never;

let n = 0;
/** A contract awaiting signature for a fresh individual client, with or without an email. */
function draftContract(email = '') {
  n += 1;
  const { lead } = captureLead({
    name: `Toggle client ${n}`,
    contact: `Toggle contact ${n}`,
    phone: `+971 50 222 ${String(1000 + n)}`,
    email,
    cityId: 'abuDhabi',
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
const tokenOf = (path: string) => path.split('/').pop() ?? '';

describe('Settings › Features', () => {
  beforeEach(() => featureIds.forEach((id) => (featureToggles[id] = false)));
  afterEach(() => featureIds.forEach((id) => (featureToggles[id] = true)));

  it('ships every feature off, each tied to the decision that keeps it off', () => {
    expect(Object.values(defaultFeatures).every((on) => !on)).toBe(true);
    expect(Object.keys(defaultFeatures).sort()).toEqual([...featureIds].sort());
    expect(Object.values(integrationFeature).every((id) => id && featureIds.includes(id))).toBe(true);
  });

  it('refuses a guarded call while its feature is off, and switches only known features to true or false', () => {
    expect(() => requireFeature('sms')).toThrow('features.off');
    expect(() => opsSettingsMock.setFeatureToggles({ unknown: true } as never, ctx)).toThrow();
    expect(() => opsSettingsMock.setFeatureToggles({ sms: 'yes' } as never, ctx)).toThrow();
    opsSettingsMock.setFeatureToggles({ sms: true }, ctx);
    expect(() => requireFeature('sms')).not.toThrow();
    expect(opsSettingsMock.settings(undefined as never, ctx)).toMatchObject({ features: { sms: true, maps: false } });
    // A provider whose feature is off cannot be set up.
    expect(() => opsSettingsMock.testIntegration({ id: 'paymentGateway' }, ctx)).toThrow('features.off');
  });

  it('without SMS prepares the link for manual WhatsApp and sends the code by email', () => {
    const noEmail = draftContract();
    expect(() => sendSigningLink(noEmail.id, 'emp-4', { otp: true })).toThrow('portal.blocked.otpNeedsEmail');
    const shared = sendSigningLink(noEmail.id, 'emp-4');
    expect(shared).toMatchObject({ channel: 'whatsapp', otpRequired: false });
    expect(shared.recipient).toBe(clientById[noEmail.clientId].contacts[0].phone);

    const withEmail = draftContract('toggle@example.com');
    const link = sendSigningLink(withEmail.id, 'emp-4');
    expect(link).toMatchObject({ channel: 'whatsapp', otpRequired: true });
    const view = getSignView(tokenOf(link.path));
    expect(view.step === 'otp' && view.otp).toMatchObject({ maskedEmail: 't••••@example.com' });
    expect(sendOtp(tokenOf(link.path)).maskedPhone).toBeUndefined();
  });

  it('without the gateway the payment page carries the bank details instead of a card form', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
    const view = getSignView(token);
    if (view.step !== 'document') throw new Error('expected the document');
    view.session.pages.forEach((p) =>
      signPageByToken({ token, pageId: p.id, signerName: 'Client Name', method: 'typed' })
    );
    const pay = getPaySession(completeSigningByToken({ token }).payToken!);
    expect(pay.onlinePayment).toBe(false);
    expect(pay.bankTransfer?.iban).toMatch(/^AE/);
    expect(pay.bankTransfer?.reference).toBe(pay.invoiceCode);

    // No reminder goes to an individual without email: nothing is sent automatically on WhatsApp.
    const invoice = invoices.find((i) => i.contractId === c.id)!;
    expect(installmentReminderMessage(invoice, 3)).toBeUndefined();
  });

  it('with one branch and no maps a new employee joins the head office and no site location is kept', () => {
    const emp = hireEmployee({
      name: 'Toggle Hire',
      title: 'Engineer',
      dept: 'sales',
      branch: 'abuDhabi',
      email: 'toggle.hire@apexaora.ae',
      phone: '+971500009999',
      basic: 3000
    });
    expect(emp.branch).toBe('dubai');

    const c = draftContract();
    const client = clientById[c.clientId];
    updateClient(client.id, {
      name: client.name.en,
      contact: client.contacts[0].name.en,
      phone: client.contacts[0].phone,
      email: '',
      type: 'individual',
      cityId: client.cityId,
      location: '25.1972, 55.2744'
    });
    expect(clientById[c.clientId].location).toBeUndefined();
  });
});
