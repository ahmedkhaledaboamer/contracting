import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  approveBoq,
  approveQuotation,
  captureLead,
  completeSurvey,
  convertLead,
  convertToProject,
  generateQuotation,
  logVerbalAcceptance,
  reviewPaymentSchedule,
  submitBoq,
  submitQuotation
} from '../handoff/engine';
import { projectGate } from '../handoff/gate';
import { reviewQc, setCheckItem } from '../operations/engine';
import {
  completeSigningByToken,
  getHandoverSession,
  getPaySession,
  getSignView,
  processWebhook,
  revokeLink,
  sendHandoverLink,
  sendOtp,
  sendPaymentLink,
  sendSigningLink,
  signHandoverByToken,
  signPageByToken,
  startPayment,
  submitTransfer,
  verifyOtp
} from './engine';
import { verifyPayment } from '../backoffice/engine';
import { consentsOf, publishLegalText, resetLegalTextsForTests } from '../settings/legalTexts';
import { decideChange, pendingChangeFor, resetSensitiveChangesForTests } from '../security/sensitiveChanges';
import { featureToggles } from '../../data/settings';
import { publicApiClient } from './repository';
import { portalSchemas } from './schemas';
import { clientById } from '../../data/clients';
import { contracts, projectHandoffs } from '../../data/chain';
import { payments } from '../../data/finance';
import { checkouts, publicLinks } from '../../data/portal';
import { checklists, projects } from '../../data/projects';
import type { SignSession } from '../../types/portal';
import { ruleFor } from '../../lib/accessPolicy';
import { salesContract } from '../sales/repository';

let n = 0;
/** A contract awaiting signature for a fresh B2C client (captureLead creates individuals). */
function draftContract() {
  n += 1;
  const { lead } = captureLead({
    name: `Portal client ${n}`,
    contact: `Portal contact ${n}`,
    phone: `+971 50 111 ${String(1000 + n)}`,
    email: `portal${n}@example.com`,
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

const tokenOf = (path: string) => path.split('/').pop() ?? '';
const documentOf = (token: string, session?: string): SignSession => {
  const view = getSignView(token, session);
  if (view.step !== 'document') throw new Error('expected the document');
  return view.session;
};
const signAllPages = (token: string, session?: string) =>
  documentOf(token, session).pages.forEach((p) =>
    signPageByToken({ token, session, pageId: p.id, signerName: 'Client Name', method: 'typed' })
  );

/** Link without an SMS code, every page signed and completed. Returns the payment token. */
function signedContract() {
  const c = draftContract();
  const token = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
  signAllPages(token);
  const done = completeSigningByToken({ token });
  return { c, token, pay: done.payToken! };
}

describe('sending and revoking links', () => {
  it('texts individuals, emails companies, and marks the contract Signature Pending', () => {
    const b2c = draftContract();
    const sms = sendSigningLink(b2c.id, 'emp-4');
    expect(sms).toMatchObject({ channel: 'sms', status: 'active', otpRequired: true });
    expect(sms.recipient).toBe(clientById[b2c.clientId].contacts[0].phone);
    expect(tokenOf(sms.path)).toMatch(/^[0-9a-f]{64}$/);
    expect(b2c.status).toBe('signaturePending');
    expect(b2c.events.map((e) => e.type)).toContain('linkSent');

    const b2b = contracts.find(
      (c) => (c.status === 'draft' || c.status === 'signaturePending') && clientById[c.clientId].type !== 'individual'
    );
    expect(sendSigningLink(b2b!.id, 'emp-4').channel).toBe('email');
  });

  it('reuses the active link when sent again, and adds a code if one is now asked for', () => {
    const c = draftContract();
    const first = sendSigningLink(c.id, 'emp-4', { otp: false });
    expect(first.otpRequired).toBe(false);
    const again = sendSigningLink(c.id, 'emp-4', { otp: true });
    expect(again.path).toBe(first.path);
    expect(again.otpRequired).toBe(true);
    expect(sendSigningLink(c.id, 'emp-4', { otp: false }).otpRequired).toBe(true);
  });

  it('closes a revoked link at once, keeps signed pages and stays Signature Pending', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
    const first = documentOf(token).pages[0];
    signPageByToken({ token, pageId: first.id, signerName: 'Client', method: 'typed' });
    expect(revokeLink({ contractId: c.id }, 'sign', 'emp-4').status).toBe('revoked');
    expect(() => getSignView(token)).toThrow('portal.revoked');
    expect(c.status).toBe('signaturePending');
    expect(() => convertToProject(c.id)).toThrow('contracts.blocked.pages');

    const fresh = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
    expect(fresh).not.toBe(token);
    expect(documentOf(fresh).pages.find((p) => p.id === first.id)?.signedAt).toBeDefined();
  });
});

describe('who signs', () => {
  it('gives staff no way to sign for the customer: only the signing link signs', () => {
    expect(Object.keys(salesContract)).not.toContain('signContract');
    expect(Object.values(salesContract).some((e) => e.path.endsWith('/contracts/:id/sign'))).toBe(false);
    expect(ruleFor('sales', 'signContract', false)).toBeUndefined();

    const c = draftContract();
    sendSigningLink(c.id, 'emp-4', { otp: false });
    logVerbalAcceptance(c.id, 'emp-4', 'Agreed on the phone');
    // Verbal acceptance is progress only: no page is signed and the contract still waits for the customer.
    expect(c.pages.every((p) => !p.signedAt)).toBe(true);
    expect(c.status).toBe('signaturePending');

    const { c: signed } = signedContract();
    expect(signed.status).toBe('signed');
    expect(signed.pages.every((p) => p.method === 'typed' && p.signedBy === 'Client Name')).toBe(true);
    expect(signed.events.filter((e) => e.type === 'pageSigned').every((e) => e.by === 'client')).toBe(true);
  });
});

describe('opening a link', () => {
  it('rejects an unknown token, a token of another kind and an expired one', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4').path);
    expect(() => getSignView('0'.repeat(64))).toThrow('portal.invalid');
    expect(() => getPaySession(token)).toThrow('portal.invalid');
    publicLinks.find((l) => l.token === token)!.expiresAt = new Date(Date.now() - 1000).toISOString();
    expect(() => getSignView(token)).toThrow('portal.expired');
  });
});

describe('SMS code', () => {
  it('shows no document before the code, and limits tries and re-sends', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4').path);
    const view = getSignView(token);
    expect(view.step).toBe('otp');
    expect(JSON.stringify(view)).not.toContain(c.quotationCode);
    expect(() => signPageByToken({ token, pageId: c.pages[0].id, signerName: 'X', method: 'typed' })).toThrow(
      'portal.otp.required'
    );

    sendOtp(token);
    for (let i = 0; i < 4; i += 1) expect(() => verifyOtp(token, '000000')).toThrow('portal.otp.wrong');
    expect(() => verifyOtp(token, '000000')).toThrow('portal.otp.locked');

    for (let i = 0; i < 3; i += 1) sendOtp(token);
    expect(() => sendOtp(token)).toThrow('portal.otp.noResends');

    const code = publicLinks.find((l) => l.token === token)!.otp!.code!;
    const { session } = verifyOtp(token, code);
    expect(getSignView(token, session).step).toBe('document');
    expect(() => verifyOtp(token, code)).toThrow('portal.otp.notSent');
  });
});

describe('signing completion', () => {
  it('covers every page of both documents and completes only when all are signed', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
    const pages = documentOf(token).pages;
    expect(new Set(pages.map((p) => p.document))).toEqual(new Set(['quotation', 'contract']));
    expect(pages).toHaveLength(8);

    pages.slice(0, -1).forEach((p) => signPageByToken({ token, pageId: p.id, signerName: 'Client', method: 'typed' }));
    expect(() => completeSigningByToken({ token })).toThrow('contracts.blocked.pages');
    expect(c.status).toBe('signaturePending');
    expect(() => sendPaymentLink(c.id, 'emp-4')).toThrow('portal.blocked.notSigned');

    signPageByToken({
      token,
      pageId: pages[pages.length - 1].id,
      signerName: 'Client',
      method: 'drawn',
      signatureData: 'data:image/png;base64,AAAA',
      userAgent: 'test-agent'
    });
    expect(c.status).toBe('signaturePending');
    const done = completeSigningByToken({ token });
    expect(c.status).toBe('signed');
    expect(done.status).toBe('completed');
    expect(done.payToken).toBeDefined();
    expect(c.pages[c.pages.length - 1]).toMatchObject({
      method: 'drawn',
      version: 1,
      origin: { userAgent: 'test-agent' }
    });
    expect(c.events.map((e) => e.type)).toEqual(expect.arrayContaining(['opened', 'pageSigned', 'completed']));
    expect(() => signPageByToken({ token, pageId: pages[0].id, signerName: 'X', method: 'typed' })).toThrow(
      'portal.blocked.alreadySigned'
    );
  });

  it('rejects a drawn signature without the drawing', () => {
    const c = draftContract();
    const token = tokenOf(sendSigningLink(c.id, 'emp-4', { otp: false }).path);
    const input = { token, pageId: c.pages[0].id, signerName: 'Client', method: 'drawn' as const };
    expect(portalSchemas.signPage.safeParse(input).success).toBe(false);
    expect(() => signPageByToken(input)).toThrow('portal.sign.signatureRequired');
  });
});

describe('first installment', () => {
  it('stays locked until signing is complete', () => {
    const c = draftContract();
    expect(() => sendPaymentLink(c.id, 'emp-4')).toThrow('portal.blocked.notSigned');
  });

  it('records a declined card as failed, then pays on retry with a new key', () => {
    const { c, pay } = signedContract();
    const declined = startPayment({ token: pay, idempotencyKey: `decline-${c.id}-xxxxxxxx`, card: 'declined' });
    expect(declined.checkout?.reference).toBeDefined();
    expect(getPaySession(pay).checkout?.status).toBe('failed');
    expect(projectGate(c).firstPaymentVerified).toBe(false);

    startPayment({ token: pay, idempotencyKey: `approve-${c.id}-xxxxxxxx`, card: 'approved' });
    expect(getPaySession(pay)).toMatchObject({ availability: 'paid', checkout: { status: 'succeeded' } });
    expect(projectGate(c).firstPaymentVerified).toBe(true);
  });

  it('never charges twice: same attempt, later attempt and repeated webhooks are all ignored', () => {
    const { c, pay } = signedContract();
    const key = `once-${c.id}-xxxxxxxx`;
    const first = startPayment({ token: pay, idempotencyKey: key, card: 'approved' });
    const reference = first.checkout!.reference;
    const count = () => payments.filter((p) => p.reference === reference).length;
    expect(count()).toBe(1);

    expect(startPayment({ token: pay, idempotencyKey: key, card: 'approved' }).duplicateIgnored).toBe(true);
    expect(startPayment({ token: pay, idempotencyKey: `${key}-2`, card: 'approved' })).toMatchObject({
      outcome: 'alreadyPaid',
      duplicateIgnored: true
    });

    const event = {
      eventId: `evt_${key}`,
      reference,
      amount: first.checkout!.amount,
      currency: first.checkout!.currency,
      status: 'succeeded' as const
    };
    expect(processWebhook(event).duplicateIgnored).toBe(true);
    expect(processWebhook({ ...event, eventId: `evt_other_${key}` })).toMatchObject({ duplicateIgnored: true });
    expect(count()).toBe(1);
  });

  it('rejects a webhook whose amount or reference does not match', () => {
    const { c, pay } = signedContract();
    const start = startPayment({ token: pay, idempotencyKey: `check-${c.id}-xxxxxxxx`, card: 'declined' });
    const base = {
      eventId: `evt-check-${c.id}`,
      reference: start.checkout!.reference,
      currency: start.checkout!.currency,
      status: 'succeeded' as const
    };
    expect(() => processWebhook({ ...base, amount: start.checkout!.amount + 1 })).toThrow(
      'portal.webhook.amountMismatch'
    );
    expect(() => processWebhook({ ...base, reference: 'APX-UNKNOWN', amount: 10 })).toThrow(
      'portal.webhook.unknownReference'
    );
    expect(() => processWebhook({ nonsense: true })).toThrow('portal.webhook.malformed');
  });

  it('opens the project exactly once, even if the webhook is delivered again', () => {
    const { c, pay } = signedContract();
    const key = `project-${c.id}-xxxxxxxx`;
    const start = startPayment({ token: pay, idempotencyKey: key, card: 'approved' });
    convertToProject(c.id);
    expect(() => convertToProject(c.id)).toThrow('contracts.blocked.converted');
    processWebhook({
      eventId: `evt_${key}`,
      reference: start.checkout!.reference,
      amount: start.checkout!.amount,
      currency: start.checkout!.currency,
      status: 'succeeded'
    });
    expect(projectHandoffs.filter((h) => h.contractCode === c.code)).toHaveLength(1);
    expect(checkouts.filter((k) => k.contractId === c.id && k.status === 'succeeded')).toHaveLength(1);
  });

  it('takes a proof of bank transfer that counts only once Finance verifies it (FIN-12)', () => {
    // The online gateway is off, as the approved requirements keep it.
    const gateway = featureToggles.onlineGateway;
    featureToggles.onlineGateway = false;
    const { c, pay } = signedContract();
    const due = getPaySession(pay).amount;
    const proof = { name: 'advice.pdf', type: 'application/pdf', size: 9, dataUrl: 'data:application/pdf;base64,AA' };
    const send = (amount: number, key: string) =>
      submitTransfer({
        token: pay,
        amount,
        reference: 'FT-1',
        proof,
        idempotencyKey: `transfer-${c.id}-${key}-xxxxxxxx`
      });
    expect(() => send(due + 1, 'a')).toThrow('finance.pay.overBalance');
    expect(() =>
      submitTransfer({
        token: pay,
        amount: due,
        proof: { ...proof, size: 0 },
        idempotencyKey: `t-${c.id}-none-xxxxxxxx`
      })
    ).toThrow('finance.pay.proofRequired');
    const first = send(due, 'b');
    expect(first.transfer.status).toBe('pending');
    expect(send(due, 'b').duplicateIgnored).toBe(true);
    expect(() => send(due, 'c')).toThrow('portal.transfer.waiting');
    expect(getPaySession(pay)).toMatchObject({ availability: 'open', transfer: { status: 'pending', amount: due } });
    expect(projectGate(c).firstPaymentVerified).toBe(false);
    // Finance verifies it (the portal recorded it, so anyone in Finance may).
    const receipt = payments.find((p) => p.code === first.transfer.code)!;
    expect(receipt).toMatchObject({ channel: 'portal', method: 'bank', reference: 'FT-1', status: 'pending' });
    verifyPayment(receipt.id, 'emp-13');
    expect(getPaySession(pay)).toMatchObject({ availability: 'paid', transfer: { status: 'verified' } });
    expect(projectGate(c).firstPaymentVerified).toBe(true);
    expect(() => send(1, 'd')).toThrow('portal.transfer.nothingDue');
    featureToggles.onlineGateway = true;
    expect(() => send(1, 'e')).toThrow('portal.transfer.useCard');
    featureToggles.onlineGateway = gateway;
  });
});

describe('handover certificate', () => {
  it('is sent only when every mandatory test passed, and signs once', () => {
    const p = projects.find((x) => x.status === 'handover' && !x.handover?.signedAt)!;
    const mandatory = checklists
      .filter((c) => c.projectId === p.id)
      .flatMap((c) => c.items.filter((i) => i.mandatory).map((i) => ({ c, i })));
    setCheckItem(mandatory[0].c.id, mandatory[0].i.id, 'fail');
    expect(() => sendHandoverLink(p.id, 'emp-12')).toThrow('portal.blocked.testsOpen');

    mandatory.forEach(({ c, i }) => setCheckItem(c.id, i.id, 'pass'));
    // The results changed, so the Technical Manager reviews them again before the link can go out.
    expect(() => sendHandoverLink(p.id, 'emp-12')).toThrow('projects.blocked.qcApproval');
    reviewQc(p.id, true, 'emp-11');
    const token = tokenOf(sendHandoverLink(p.id, 'emp-12').path);
    const signed = signHandoverByToken({ token, signerName: 'Client', signatureData: 'data:image/png;base64,AAAA' });
    expect(signed.signedAt).toBeDefined();
    expect(new Date(signed.warrantyEnd) > new Date(signed.warrantyStart)).toBe(true);
    expect(p.status).toBe('completed');
    expect(signHandoverByToken({ token, signerName: 'Someone else' }).signedBy).toBe('Client');
  });
});

describe('handover certificate consent', () => {
  afterEach(() => {
    resetLegalTextsForTests();
    resetSensitiveChangesForTests();
  });

  /** Publishes a portal text; when it waits for approval (sensitive change), the CEO approves it. */
  const publishPortalText = (kind: 'portalTerms' | 'portalPrivacy', en: string) => {
    publishLegalText(kind, { en, ar: en }, 'emp-14');
    const pending = pendingChangeFor('legalText', kind);
    if (pending) decideChange(pending.id, true, 'emp-1', 'ceo');
  };

  const readyHandover = () => {
    const p = projects.find((x) => x.status === 'handover' && !x.handover?.signedAt)!;
    checklists
      .filter((c) => c.projectId === p.id)
      .forEach((c) => c.items.filter((i) => i.mandatory).forEach((i) => setCheckItem(c.id, i.id, 'pass')));
    reviewQc(p.id, true, 'emp-11');
    return { p, token: tokenOf(sendHandoverLink(p.id, 'emp-12').path) };
  };

  it('asks for the published Terms and Privacy Policy like contract signing, records them and keeps them on the certificate', () => {
    const { p, token } = readyHandover();
    expect(getHandoverSession(token).consent).toBeUndefined();
    publishPortalText('portalTerms', 'Terms v1');
    publishPortalText('portalPrivacy', 'Privacy v1');
    expect(getHandoverSession(token).consent).toEqual([
      { kind: 'portalTerms', version: 1 },
      { kind: 'portalPrivacy', version: 1 }
    ]);

    // Without consent: refused with the same key as the contract signing page, and nothing is recorded.
    expect(() => signHandoverByToken({ token, signerName: 'Client' })).toThrow('portal.legal.consentRequired');
    expect(p.handover?.signedAt).toBeUndefined();
    expect(consentsOf(p.clientId)).toEqual([]);
    // Accepted while a mandatory test is open: refused, and the consent is not recorded either.
    const list = checklists.find((c) => c.projectId === p.id && c.items.some((i) => i.mandatory))!;
    const item = list.items.find((i) => i.mandatory)!;
    setCheckItem(list.id, item.id, 'fail');
    expect(() => signHandoverByToken({ token, signerName: 'Client', acceptLegal: true })).toThrow();
    expect(consentsOf(p.clientId)).toEqual([]);
    setCheckItem(list.id, item.id, 'pass');
    reviewQc(p.id, true, 'emp-11');

    const signed = signHandoverByToken({ token, signerName: 'Client', acceptLegal: true, userAgent: 'Test browser' });
    expect(signed.signedAt).toBeDefined();
    expect(signed.consent).toBeUndefined();
    expect(consentsOf(p.clientId)).toMatchObject([
      { kind: 'portalTerms', version: 1, projectId: p.id, userAgent: 'Test browser' },
      { kind: 'portalPrivacy', version: 1, projectId: p.id, userAgent: 'Test browser' }
    ]);
    // The internal handover record shows which versions were accepted, and when.
    expect(p.handover?.consent).toMatchObject([
      { kind: 'portalTerms', version: 1, userAgent: 'Test browser' },
      { kind: 'portalPrivacy', version: 1, userAgent: 'Test browser' }
    ]);
    expect(p.handover?.consent?.[0].acceptedAt).toBeDefined();
  });

  it('the schema keeps the consent fields', () => {
    expect(
      portalSchemas.signHandover.parse({
        token: 'a'.repeat(32),
        signerName: 'Client',
        acceptLegal: true,
        userAgent: 'UA'
      })
    ).toMatchObject({ acceptLegal: true, userAgent: 'UA' });
  });
});

describe('isolation from the internal app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('never sends the staff token from the public client', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await publicApiClient.request('GET', '/public/sign/abc');
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
  });

  it('mounts the customer pages on the root, outside the staff shell', async () => {
    const { publicRoutes } = await import('../../lib/router');
    expect(publicRoutes.map((r) => r.options.getParentRoute().id)).toEqual([
      '__root__',
      '__root__',
      '__root__',
      '__root__',
      '__root__'
    ]);
  }, 60_000); // loads every page module of the app

  it('never sends costs or margins to the signing page', () => {
    const { token } = signedContract();
    const json = JSON.stringify(getSignView(token));
    expect(json).not.toMatch(/unitCost|margin|"cost"/);
  });
});
