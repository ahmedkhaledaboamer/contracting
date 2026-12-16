import type { L } from '../../types/domain';
import { acceptedInForce, consentNeeded, requireConsent } from '../settings/legalTexts';
import type { Contract, ContractPage } from '../../types/records';
import type {
  CheckoutView,
  HandoverSession,
  InvoiceVerification,
  InvoiceView,
  LinkChannel,
  LinkKind,
  LinkStatus,
  OtpView,
  PayStart,
  PaySession,
  PublicLink,
  PublicLinkSummary,
  SignSession,
  SignView,
  TestCard,
  WebhookResult,
  TransferInput,
  TransferView
} from '../../types/portal';
import { boqs, contracts, quotations } from '../../data/chain';
import { invoices, payments } from '../../data/finance';
import type { Payment } from '../../types/backoffice';
import { clientById } from '../../data/clients';
import { checklists, projects } from '../../data/projects';
import { checkouts, publicLinks, webhookEvents, type Checkout } from '../../data/portal';
import { automationSettings, featureOn } from '../../data/settings';
import { cityById } from '../../config/cities';
import { companyProfile } from '../../data/systemSettings';
import { mandatoryTestBlockers, qcApproved } from '../../utils/projects';
import {
  awaitingSignature,
  contractOnHold,
  completeSigning,
  logContractEvent,
  markSignaturePending,
  signContractPage
} from '../handoff/engine';
import { advanceInvoiceOf, projectGate } from '../handoff/gate';
import { failPayment, recordPayment, verifyPayment } from '../backoffice/engine';
import { signHandover } from '../operations/engine';
import { assertTestsPassed } from '../operations/engine/progress';
import { must, nextSerial } from '../engineUtils';
import { documentLines, messageFromTemplate, templateValuesFor } from '../settings/engine';
import { createMockPaymentProvider, type PaymentProvider } from './paymentProvider';
import { warrantyTermsOf } from '../service/warranty';
import { dayOf, termEnd } from '../service/amcTerms';
import { splitByPercent } from '../../utils/money';
import { issued, openBalance } from '../../utils/finance';
import { auditSensitive } from '../security/audit';
import { invoiceVerifyToken } from './verifyToken';

/**
 * The customer side. A customer has no login: a token link (SMS for B2C, email for B2B) is the only access, and
 * a token opens exactly one thing: one quotation + contract to sign, one installment to pay, or one certificate.
 * Errors are translation keys. The mock layer maps 'portal.invalid' to 404, 'portal.expired' and
 * 'portal.revoked' to 410, and 'portal.otp.required' to 401.
 */

const DAY = 86_400_000;
/** How long each kind of link stays open (Settings › Automation; 14, 7 and 14 days by default). */
const lifetimeDays = (kind: LinkKind): number =>
  kind === 'pay' ? automationSettings.paymentLinkDays : automationSettings.signingLinkDays;
const OTP_ATTEMPTS = 5;
const OTP_RESENDS = 3;
/** The payment gateway and the client are not staff: they are recorded under these actors. */
const GATEWAY_ACTOR = 'system:gateway';
const CLIENT_ACTOR = 'client';
const SYSTEM_ACTOR = 'system';

const nowIso = () => new Date().toISOString();
const random = () => globalThis.crypto.randomUUID().replace(/-/g, '');
/** 256 random bits: long enough that guessing a live token is not a realistic attack. */
const newToken = () => random() + random();
const linkPath = (link: Pick<PublicLink, 'kind' | 'token'>) => `/${link.kind}/${link.token}`;

const contractOf = (id: string) =>
  must(
    contracts.find((c) => c.id === id),
    'Contract'
  );
const projectOf = (id: string) =>
  must(
    projects.find((p) => p.id === id),
    'Project'
  );

/* ---------- link lifecycle ---------- */

function linkStatus(link: PublicLink): LinkStatus {
  if (link.revokedAt) return 'revoked';
  if (link.usedAt) return 'used';
  if (link.expiresAt <= nowIso()) return 'expired';
  return 'active';
}

/** B2C: SMS (or, with SMS off in Settings › Features, manual WhatsApp) to the contact's phone; B2B: email. */
function channelFor(clientId: string): { channel: LinkChannel; recipient: string } {
  const client = must(clientById[clientId], 'Client');
  const contact = client.contacts[0];
  return client.type === 'individual'
    ? { channel: featureOn('sms') ? 'sms' : 'whatsapp', recipient: contact?.phone ?? '' }
    : { channel: 'email', recipient: contact?.email ?? '' };
}

/** The template values of the contract (or project) a link belongs to, with the link itself. */
function linkValues(link: PublicLink) {
  const project = link.projectId ? projects.find((p) => p.id === link.projectId) : undefined;
  const contractId = link.contractId ?? contracts.find((c) => project && c.projectCode === project.code)?.id ?? '';
  const values = templateValuesFor(contractId, linkPath(link));
  if (project) {
    values.en['project.code'] = values.ar['project.code'] = project.code;
    values.en['project.name'] = project.title.en;
    values.ar['project.name'] = project.title.ar;
  }
  return values;
}

const linkUse = { sign: 'signingLink', pay: 'paymentLink', handover: 'handoverLink' } as const;

/**
 * The message sent with a link: the default SMS or email template for it (Settings › Templates), or the built-in
 * text when there is none or a value it needs is missing.
 */
function messageFor(link: PublicLink, code: string): L {
  if (link.kind === 'invoice')
    return {
      en: `Apexaora: your invoice ${code} is here: ${linkPath(link)}`,
      ar: `Apexaora: فاتورتك ${code} على الرابط: ${linkPath(link)}`
    };
  // Manual WhatsApp shares the short (SMS) text.
  const templated = messageFromTemplate(
    link.channel === 'email' ? 'email' : 'sms',
    linkUse[link.kind],
    linkValues(link)
  );
  if (templated) return templated.body;
  const url = linkPath(link);
  if (link.kind === 'sign')
    return {
      en: `Apexaora: your quotation and contract ${code} are ready to review and sign: ${url}`,
      ar: `Apexaora: عرض السعر والعقد ${code} جاهزان للمراجعة والتوقيع: ${url}`
    };
  if (link.kind === 'pay')
    return {
      en: `Apexaora: your first installment for ${code} is ready to pay: ${url}`,
      ar: `Apexaora: الدفعة الأولى للعقد ${code} جاهزة للسداد: ${url}`
    };
  return {
    en: `Apexaora: the handover certificate for ${code} is ready to sign: ${url}`,
    ar: `Apexaora: شهادة التسليم للمشروع ${code} جاهزة للتوقيع: ${url}`
  };
}

interface LinkTarget {
  contractId?: string;
  projectId?: string;
  invoiceId?: string;
}

const isActiveFor = (l: PublicLink, kind: LinkKind, target: LinkTarget) =>
  l.kind === kind &&
  linkStatus(l) === 'active' &&
  (target.contractId
    ? l.contractId === target.contractId
    : target.invoiceId
      ? l.invoiceId === target.invoiceId
      : l.projectId === target.projectId);

/** Re-sending reuses the active link, so the customer's earlier message keeps working and progress is kept. */
function issue(
  kind: LinkKind,
  target: LinkTarget,
  clientId: string,
  by: string,
  otp = false,
  to = channelFor
): PublicLink {
  const active = publicLinks.find((l) => isActiveFor(l, kind, target));
  if (active) {
    Object.assign(active, { sentAt: nowIso(), sentBy: by });
    // Asking for a code on re-send tightens the link; a re-send never drops a code already required.
    if (otp && !active.otp) active.otp = { attemptsLeft: OTP_ATTEMPTS, resendsLeft: OTP_RESENDS, sessions: [] };
    return active;
  }
  const link: PublicLink = {
    token: newToken(),
    kind,
    ...target,
    ...to(clientId),
    sentBy: by,
    sentAt: nowIso(),
    expiresAt: new Date(Date.now() + lifetimeDays(kind) * DAY).toISOString(),
    otp: otp ? { attemptsLeft: OTP_ATTEMPTS, resendsLeft: OTP_RESENDS, sessions: [] } : undefined
  };
  publicLinks.unshift(link);
  return link;
}

const summary = (link: PublicLink, code: string): PublicLinkSummary => ({
  kind: link.kind,
  channel: link.channel,
  recipient: link.recipient,
  sentAt: link.sentAt,
  expiresAt: link.expiresAt,
  usedAt: link.usedAt,
  status: linkStatus(link),
  otpRequired: Boolean(link.otp),
  path: linkPath(link),
  message: messageFor(link, code)
});

/**
 * One link carries the quotation and the contract together. Sending it moves the contract to Signature Pending.
 * The mock sender records the message on the contract's event log (and so in the audit log).
 */
export function sendSigningLink(
  contractId: string,
  actorId: string,
  { otp }: { otp?: boolean } = {}
): PublicLinkSummary {
  const c = contractOf(contractId);
  if (!awaitingSignature(c)) throw new Error('portal.blocked.alreadySigned');
  if (contractOnHold(c)) throw new Error('contracts.blocked.onHold');
  // Without SMS (Settings › Features) the code goes by email: asking for one needs the client's email, and left
  // unsaid a code is asked for only when it can reach the client.
  const canSendCode = featureOn('sms') || Boolean(clientById[c.clientId]?.contacts[0]?.email);
  if (otp && !canSendCode) throw new Error('portal.blocked.otpNeedsEmail');
  const link = issue('sign', { contractId }, c.clientId, actorId, otp ?? canSendCode);
  markSignaturePending(c);
  logContractEvent(c, 'linkSent', actorId, `${link.channel}:${link.recipient}`);
  return summary(link, c.code);
}

/** Payment links exist only once signing is complete, so the first installment is never asked for early. */
export function sendPaymentLink(contractId: string, actorId: string): PublicLinkSummary {
  const c = contractOf(contractId);
  if (awaitingSignature(c) || !advanceInvoiceOf(c)) throw new Error('portal.blocked.notSigned');
  if (projectGate(c).firstPaymentVerified) throw new Error('portal.blocked.alreadyPaid');
  const link = issue('pay', { contractId }, c.clientId, actorId);
  logContractEvent(c, 'paymentLinkSent', actorId, `${link.channel}:${link.recipient}`);
  return summary(link, c.code);
}

/** The certificate goes out only when handover is ready: the project is at handover and every mandatory test passed. */
export function sendHandoverLink(projectId: string, actorId: string): PublicLinkSummary {
  const p = projectOf(projectId);
  if (p.status === 'completed') throw new Error('portal.blocked.handedOver');
  if (p.status !== 'handover') throw new Error('portal.blocked.notHandover');
  if (mandatoryTestBlockers(checklists, p.id).length > 0) throw new Error('portal.blocked.testsOpen');
  if (!qcApproved(checklists, p.id)) throw new Error('projects.blocked.qcApproval');
  return summary(issue('handover', { projectId }, p.clientId, actorId), p.code);
}

/** Closes a link at once. Anything already signed stays signed; the contract stays Signature Pending. */
export function revokeLink(
  target: { contractId?: string; projectId?: string },
  kind: LinkKind,
  actorId: string
): PublicLinkSummary {
  const link = publicLinks.find((l) => isActiveFor(l, kind, target));
  if (!link) throw new Error('portal.blocked.noActiveLink');
  Object.assign(link, { revokedAt: nowIso(), revokedBy: actorId });
  const c = target.contractId ? contractOf(target.contractId) : undefined;
  if (c) logContractEvent(c, 'linkRevoked', actorId, kind);
  return summary(link, c?.code ?? projectOf(must(target.projectId, 'Project')).code);
}

/**
 * FIN-10: a link to one issued invoice for staff to share by hand on WhatsApp. Nothing is sent, so only the attempt to
 * share is logged, never a delivery.
 */
export function shareInvoice(invoiceId: string, actorId: string): PublicLinkSummary {
  const inv = must(
    invoices.find((i) => i.id === invoiceId),
    'Invoice'
  );
  if (!issued(inv)) throw new Error('finance.inv.shareIssued');
  const phone = clientById[inv.clientId]?.contacts[0]?.phone ?? '';
  if (phone.replace(/\D/g, '').length < 8) throw new Error('portal.blocked.noPhone');
  const link = issue('invoice', { invoiceId }, inv.clientId, actorId, false, () => ({
    channel: 'whatsapp',
    recipient: phone
  }));
  auditSensitive(actorId, 'finance', `prepared invoice ${inv.code} to share on WhatsApp`, inv.id);
  return summary(link, inv.code);
}

export function revokeInvoiceShare(invoiceId: string, actorId: string): PublicLinkSummary {
  const inv = must(
    invoices.find((i) => i.id === invoiceId),
    'Invoice'
  );
  const link = publicLinks.find((l) => isActiveFor(l, 'invoice', { invoiceId }));
  if (!link) throw new Error('portal.blocked.noActiveLink');
  Object.assign(link, { revokedAt: nowIso(), revokedBy: actorId });
  auditSensitive(actorId, 'finance', `revoked the link of invoice ${inv.code}`, inv.id);
  return summary(link, inv.code);
}

/** The customer's view of a shared invoice: the document as issued, and what is still owed. */
export function getInvoiceView(token: string): InvoiceView {
  const link = resolve(token, 'invoice');
  const inv = invoices.find((i) => i.id === link.invoiceId);
  if (!inv) throw new Error('portal.invalid');
  // A voided invoice is no longer anyone's to see.
  if (!issued(inv)) throw new Error('portal.revoked');
  const doc = inv.original;
  return {
    company: sellerName(),
    trn: companyProfile.trn,
    clientName: doc?.customer.name ?? clientById[inv.clientId].name,
    code: doc?.code ?? inv.code,
    label: inv.label,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    currency: inv.currency,
    net: doc?.net ?? inv.net,
    vatRate: doc?.vatRate ?? inv.vatRate,
    vat: doc?.vat ?? inv.vat,
    total: doc?.total ?? inv.total,
    balance: Math.max(0, openBalance(inv)),
    lines: doc?.lines,
    bankTransfer: {
      accountName: companyProfile.legalName,
      bankName: companyProfile.bankName,
      iban: companyProfile.iban,
      swift: companyProfile.swift,
      reference: inv.code
    },
    expiresAt: link.expiresAt
  };
}

/* ---------- the invoice QR check ---------- */

/** "Example Trading LLC" → "E*** T*** L***": enough to recognise, not to read (the API's InvoiceVerificationService::mask). */
export const maskName = (name: string) =>
  name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .map((w) => `${Array.from(w)[0]}***`)
    .join(' ');

/** Statuses that never were a tax invoice. */
const NEVER_ISSUED = new Set(['proforma', 'pendingApproval', 'rejected']);
const VERIFY_PER_MINUTE = 20;
/** When each check in the last minute was made. */
const verifyChecks: number[] = [];
export const resetVerifyLimitForTests = () => verifyChecks.splice(0);

/**
 * The public check behind a tax invoice's QR code. The token is checked before anything is looked up, and a wrong
 * token, an unknown number and a document that is no tax invoice all give the same 'portal.invalid'. A match gives
 * only what the QR code prints, the status and a masked customer name. The mock keeps no PDFs, so `pdf` is null.
 */
export function verifyInvoice(code: string, token: string, now = Date.now()): InvoiceVerification {
  // The API's throttle:invoice-verify: 20 checks a minute (per IP there; this browser here).
  while (verifyChecks.length && verifyChecks[0] <= now - 60_000) verifyChecks.shift();
  if (verifyChecks.length >= VERIFY_PER_MINUTE) throw new Error('portal.tooMany');
  verifyChecks.push(now);
  if (invoiceVerifyToken(code) !== token.toLowerCase()) throw new Error('portal.invalid');
  const inv = invoices.find((i) => i.code === code);
  if (!inv || NEVER_ISSUED.has(inv.status)) throw new Error('portal.invalid');
  const doc = inv.original;
  const credits = (inv.creditNotes ?? []).filter((c) => (c.status ?? 'approved') === 'approved');
  const name = doc?.customer.name ?? clientById[inv.clientId]?.name ?? { en: '', ar: '' };
  return {
    seller: sellerName(),
    sellerTrn: companyProfile.trn ?? '',
    code: doc?.code ?? inv.code,
    issueDate: doc?.issueDate ?? inv.issueDate,
    currency: inv.currency,
    total: doc?.total ?? inv.total,
    vat: doc?.vat ?? inv.vat,
    status: inv.status === 'void' ? 'cancelled' : credits.length ? 'credited' : 'valid',
    credited: Math.round(credits.reduce((s, c) => s + c.total, 0) * 100) / 100,
    customer: { en: maskName(name.en), ar: maskName(name.ar) },
    pdf: null
  };
}

function linksForContract(contractId: string): PublicLinkSummary[] {
  const c = contracts.find((x) => x.id === contractId);
  return c ? publicLinks.filter((l) => l.contractId === contractId).map((l) => summary(l, c.code)) : [];
}

/** For staff lists: contracts with their links attached. */
export const withLinks = (list: Contract[]): Contract[] => list.map((c) => ({ ...c, links: linksForContract(c.id) }));

/* ---------- opening a link ---------- */

/** A used link still opens (to show what was signed or paid); a revoked or expired one does not. */
function resolve(token: string, kind: LinkKind): PublicLink {
  const link = publicLinks.find((l) => l.token === token && l.kind === kind);
  if (!link) throw new Error('portal.invalid');
  if (link.revokedAt) throw new Error('portal.revoked');
  if (!link.usedAt && link.expiresAt <= nowIso()) throw new Error('portal.expired');
  return link;
}

/** The seller named on customer pages: the legal name from Settings › Company profile (one UAE entity). */
const sellerName = () => ({ ...companyProfile.legalName });

/* ---------- SMS code ---------- */

const maskPhone = (phone: string) => {
  const digits = phone.replace(/\s/g, '');
  return digits.length > 4 ? `•••• ${digits.slice(-4)}` : '••••';
};

/** "omar@example.com" → "o••••@example.com". */
const maskEmail = (email: string) => {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}••••@${domain}`;
};

/** Where the signing code goes: the phone by SMS, or the client's email while SMS is off (Settings › Features). */
const codeTarget = (clientId: string) => {
  const contact = clientById[clientId].contacts[0];
  return featureOn('sms') || !contact?.email
    ? { maskedPhone: maskPhone(contact?.phone ?? '') }
    : { maskedEmail: maskEmail(contact.email) };
};

function otpView(link: PublicLink, clientId: string): OtpView {
  const otp = must(link.otp, 'Code');
  return {
    ...codeTarget(clientId),
    sentAt: otp.sentAt,
    attemptsLeft: otp.attemptsLeft,
    resendsLeft: otp.resendsLeft,
    demoCode: otp.code
  };
}

/** Throws unless the link needs no code, or this browser has verified one. */
function requireAccess(link: PublicLink, session?: string) {
  if (link.otp && !(session && link.otp.sessions.includes(session))) throw new Error('portal.otp.required');
}

/**
 * Sends (or re-sends) the 6-digit code: by SMS while Settings › Features has SMS on, otherwise by email. The first
 * send is free; re-sends are limited.
 */
export function sendOtp(token: string): OtpView {
  const link = resolve(token, 'sign');
  const otp = must(link.otp, 'Code');
  const c = contractOf(must(link.contractId, 'Contract'));
  if (!featureOn('sms') && !clientById[c.clientId].contacts[0]?.email) throw new Error('portal.otp.noChannel');
  if (otp.sentAt) {
    if (otp.resendsLeft <= 0) throw new Error('portal.otp.noResends');
    otp.resendsLeft -= 1;
  }
  otp.code = String(Math.floor(100_000 + Math.random() * 900_000));
  otp.sentAt = nowIso();
  otp.attemptsLeft = OTP_ATTEMPTS;
  const target = codeTarget(c.clientId);
  logContractEvent(c, 'otpSent', SYSTEM_ACTOR, target.maskedPhone ?? target.maskedEmail ?? '');
  return otpView(link, c.clientId);
}

/** Checks the code. Each code is single-use and allows a limited number of tries. */
export function verifyOtp(token: string, code: string): { session: string } {
  const link = resolve(token, 'sign');
  const otp = must(link.otp, 'Code');
  const c = contractOf(must(link.contractId, 'Contract'));
  if (!otp.sentAt || !otp.code) throw new Error('portal.otp.notSent');
  if (otp.attemptsLeft <= 0) throw new Error('portal.otp.locked');
  if (code.trim() !== otp.code) {
    otp.attemptsLeft -= 1;
    logContractEvent(c, 'otpFailed', CLIENT_ACTOR);
    throw new Error(otp.attemptsLeft <= 0 ? 'portal.otp.locked' : 'portal.otp.wrong');
  }
  const session = random();
  otp.sessions.push(session);
  otp.code = undefined;
  logContractEvent(c, 'otpVerified', CLIENT_ACTOR);
  return { session };
}

/* ---------- signing ---------- */

const pageView = ({ id, document, label, signedAt, signedBy, version }: ContractPage) => ({
  id,
  document,
  label,
  signedAt,
  signedBy,
  version
});

function signSession(link: PublicLink): SignSession {
  const c = contractOf(must(link.contractId, 'Contract'));
  const q = must(
    quotations.find((x) => x.id === c.quotationId),
    'Quotation'
  );
  const boq = boqs.find((b) => b.code === q.boqCode);
  const payLink = !awaitingSignature(c)
    ? publicLinks.find((l) => l.kind === 'pay' && l.contractId === c.id && !l.revokedAt)
    : undefined;
  return {
    company: sellerName(),
    clientName: clientById[c.clientId].name,
    title: c.title,
    quotationCode: q.code,
    quotationVersion: q.version,
    contractCode: c.code,
    contractVersion: c.version,
    currency: c.currency,
    lines: q.lines,
    // Scope shows names and quantities only: never unit costs or margins.
    scope: (boq?.items ?? []).map((i) => ({ name: i.name, qty: i.qty, system: i.system })),
    net: q.net,
    vatRate: q.vat,
    vat: q.total - q.net,
    total: q.total,
    installments: c.milestones.map((m, i, all) => ({
      ...m,
      amount: splitByPercent(
        c.total,
        all.map((x) => x.percent)
      )[i]
    })),
    warrantyMonths: 12,
    terms: documentLines('contractTerms', templateValuesFor(c.id)),
    quotationTerms: documentLines('quotationTerms', templateValuesFor(c.id)),
    pages: c.pages.map(pageView),
    status: awaitingSignature(c) ? 'pending' : 'completed',
    completedAt: awaitingSignature(c) ? undefined : c.signedAt,
    expiresAt: link.expiresAt,
    payToken: payLink?.token,
    // The portal texts in force this customer has not accepted yet (none while they are empty).
    ...(awaitingSignature(c) && consentNeeded(c.clientId).length ? { consent: consentNeeded(c.clientId) } : {})
  };
}

export function getSignView(token: string, session?: string): SignView {
  const link = resolve(token, 'sign');
  const c = contractOf(must(link.contractId, 'Contract'));
  if (link.otp && !(session && link.otp.sessions.includes(session)))
    return { step: 'otp', company: sellerName(), expiresAt: link.expiresAt, otp: otpView(link, c.clientId) };
  if (!c.events.some((e) => e.type === 'opened')) logContractEvent(c, 'opened', CLIENT_ACTOR);
  return { step: 'document', session: signSession(link) };
}

export interface SignPageInput {
  token: string;
  session?: string;
  pageId: string;
  signerName: string;
  method: 'drawn' | 'typed';
  /** PNG data URL, required when the signature is drawn. */
  signatureData?: string;
  /** Sent by the browser; a backend adds the IP from the request. */
  userAgent?: string;
  /** The portal Terms of Use and Privacy Policy in force, once set: accepted with the first page signed. */
  acceptLegal?: boolean;
}

export function signPageByToken(input: SignPageInput): SignSession {
  const link = resolve(input.token, 'sign');
  requireAccess(link, input.session);
  if (link.usedAt) throw new Error('portal.blocked.alreadySigned');
  const c = contractOf(must(link.contractId, 'Contract'));
  if (!input.signerName.trim()) throw new Error('portal.sign.nameRequired');
  if (input.method === 'drawn' && !input.signatureData) throw new Error('portal.sign.signatureRequired');
  // The portal's Terms of Use and Privacy Policy, once set: accepted (and recorded) before the first signature.
  if (!c.pages.find((p) => p.id === input.pageId)?.signedAt)
    requireConsent(c.clientId, c.id, input.acceptLegal === true, input.userAgent);
  signContractPage(c.id, input.pageId, input.signerName.trim(), {
    method: input.method,
    signatureData: input.method === 'drawn' ? input.signatureData : undefined,
    origin: { userAgent: input.userAgent?.slice(0, 300) }
  });
  return signSession(link);
}

/**
 * The customer's final step. Only when every page of both documents is signed does the contract become signed;
 * the signing link is then used up and the payment link for the first installment is released and sent.
 */
export function completeSigningByToken({ token, session }: { token: string; session?: string }): SignSession {
  const link = resolve(token, 'sign');
  requireAccess(link, session);
  const c = contractOf(must(link.contractId, 'Contract'));
  if (awaitingSignature(c)) {
    completeSigning(c.id, CLIENT_ACTOR);
    link.usedAt = nowIso();
    const pay = issue('pay', { contractId: c.id }, c.clientId, SYSTEM_ACTOR);
    logContractEvent(c, 'paymentLinkSent', SYSTEM_ACTOR, `${pay.channel}:${pay.recipient}`);
  }
  return signSession(link);
}

/* ---------- paying the first installment ---------- */

const checkoutView = (k: Checkout): CheckoutView => ({
  reference: k.reference,
  status: k.status,
  amount: k.amount,
  currency: k.currency,
  paymentCode: k.paymentCode
});

const latestCheckout = (token: string) =>
  checkouts.filter((k) => k.token === token).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

function paySession(link: PublicLink): PaySession {
  const c = contractOf(must(link.contractId, 'Contract'));
  const invoice = advanceInvoiceOf(c);
  const term = c.milestones[0];
  const latest = latestCheckout(link.token);
  return {
    company: sellerName(),
    clientName: clientById[c.clientId].name,
    contractCode: c.code,
    invoiceCode: invoice?.code,
    label: invoice?.label ?? term?.label ?? { en: '', ar: '' },
    percent: term?.percent ?? 0,
    currency: invoice?.currency ?? c.currency,
    net: invoice?.net ?? 0,
    vat: invoice?.vat ?? 0,
    amount: invoice ? openBalance(invoice) : 0,
    dueDate: invoice?.dueDate,
    availability: awaitingSignature(c) || !invoice ? 'locked' : projectGate(c).firstPaymentVerified ? 'paid' : 'open',
    expiresAt: link.expiresAt,
    pagesLeft: c.pages.filter((p) => !p.signedAt).length,
    checkout: latest ? checkoutView(latest) : undefined,
    transfer: invoice ? transferOf(invoice.id) : undefined,
    // FIN-12: without the online gateway (Settings › Features) the customer pays by bank transfer quoting the
    // invoice, and Finance verifies the receipt.
    onlinePayment: featureOn('onlineGateway'),
    bankTransfer: featureOn('onlineGateway')
      ? undefined
      : {
          accountName: companyProfile.legalName,
          bankName: companyProfile.bankName,
          iban: companyProfile.iban,
          swift: companyProfile.swift,
          reference: invoice?.code ?? c.code
        }
  };
}

/** FIN-12: who records a transfer the customer uploaded on the page. */
export const PORTAL_ACTOR = 'system:portal';

const transferView = (p: Payment): TransferView => ({
  code: p.code,
  amount: p.amount,
  status: p.status as TransferView['status'],
  at: p.date
});
const transferOf = (invoiceId: string) => {
  const sent = payments
    .filter((p) => p.invoiceId === invoiceId && p.channel === 'portal')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return sent ? transferView(sent) : undefined;
};

/**
 * FIN-12: without the online gateway, the customer uploads the proof of the bank transfer. It is recorded as a receipt
 * waiting for Finance, who verify it against the bank: nothing counts before that. One transfer waits at a time; the
 * same key never records twice; never more than is still due.
 */
export function submitTransfer({ token, amount, reference, proof, idempotencyKey }: TransferInput) {
  const link = resolve(token, 'pay');
  const session = paySession(link);
  if (session.availability === 'locked') throw new Error('portal.blocked.notSigned');
  if (featureOn('onlineGateway')) throw new Error('portal.transfer.useCard');
  const invoice = must(advanceInvoiceOf(contractOf(must(link.contractId, 'Contract'))), 'Invoice');
  const same = payments.find((p) => p.idempotencyKey === idempotencyKey);
  if (same) return { transfer: transferView(same), duplicateIgnored: true };
  if (payments.some((p) => p.invoiceId === invoice.id && p.channel === 'portal' && p.status === 'pending'))
    throw new Error('portal.transfer.waiting');
  const waiting = payments
    .filter((p) => p.invoiceId === invoice.id && p.status === 'pending' && !p.recovery)
    .reduce((s, p) => s + p.amount, 0);
  const due = Math.round((openBalance(invoice) - waiting) * 100) / 100;
  if (session.availability === 'paid' || due <= 0) throw new Error('portal.transfer.nothingDue');
  if (Math.round((amount - due) * 100) / 100 > 0) throw new Error('finance.pay.overBalance');
  if (!proof?.dataUrl?.startsWith('data:') || !(proof.size > 0)) throw new Error('finance.pay.proofRequired');
  const { payment } = recordPayment({
    invoiceId: invoice.id,
    amount: Math.round(amount * 100) / 100,
    method: 'bank',
    reference: reference?.trim() || invoice.code,
    by: PORTAL_ACTOR,
    idempotencyKey,
    proof,
    channel: 'portal'
  });
  return { transfer: transferView(payment), duplicateIgnored: false };
}

export function getPaySession(token: string): PaySession {
  return paySession(resolve(token, 'pay'));
}

/** Webhooks land here: from the mock provider after its delay, or from POST /public/webhooks/payment. */
export function processWebhook(payload: unknown): WebhookResult {
  const event = provider.handleWebhook(payload);
  const seen = webhookEvents.get(event.eventId);
  if (seen) return { ...seen, duplicateIgnored: true };
  const checkout = checkouts.find((k) => k.reference === event.reference);
  if (!checkout) throw new Error('portal.webhook.unknownReference');
  if (event.amount !== checkout.amount || event.currency !== checkout.currency)
    throw new Error('portal.webhook.amountMismatch');

  let result: WebhookResult;
  if (checkout.status !== 'processing') {
    // A second event for a checkout already settled: report it, record nothing.
    result = { accepted: true, duplicateIgnored: true, status: checkout.status };
  } else {
    const c = contractOf(checkout.contractId);
    const { payment } = recordPayment({
      invoiceId: checkout.invoiceId,
      amount: checkout.amount,
      method: 'card',
      reference: checkout.reference,
      by: GATEWAY_ACTOR,
      idempotencyKey: checkout.idempotencyKey,
      channel: 'gateway'
    });
    if (event.status === 'succeeded') {
      if (payment.status === 'pending') verifyPayment(payment.id, GATEWAY_ACTOR);
      Object.assign(checkout, { status: 'succeeded', paymentId: payment.id, paymentCode: payment.code });
      const link = publicLinks.find((l) => l.token === checkout.token);
      if (link && !link.usedAt) link.usedAt = nowIso();
      logContractEvent(c, 'paymentReceived', GATEWAY_ACTOR, payment.code);
    } else {
      if (payment.status === 'pending') failPayment(payment.id, GATEWAY_ACTOR);
      checkout.status = 'failed';
      logContractEvent(c, 'paymentFailed', GATEWAY_ACTOR, checkout.reference);
    }
    result = { accepted: true, duplicateIgnored: false, status: checkout.status };
  }
  webhookEvents.set(event.eventId, result);
  return result;
}

/** Delivery is in-process: the provider "calls" the webhook a moment after the checkout starts. */
const provider: PaymentProvider = createMockPaymentProvider(
  () => (payload) => {
    try {
      processWebhook(payload);
    } catch {
      /* a rejected delivery is the provider's to retry; nothing is recorded */
    }
  },
  import.meta.env.MODE === 'test' ? 0 : 1_400
);

export interface PayInput {
  token: string;
  /** One key per checkout attempt, generated by the page. A repeat with the same key never charges twice. */
  idempotencyKey: string;
  card: TestCard;
}

/** Starts a checkout. The result comes from the webhook; the page polls the session meanwhile. */
export function startPayment({ token, idempotencyKey, card }: PayInput): PayStart {
  const link = resolve(token, 'pay');
  const session = paySession(link);
  if (session.availability === 'locked') throw new Error('portal.blocked.notSigned');
  const same = checkouts.find((k) => k.idempotencyKey === idempotencyKey);
  if (same) return { checkout: checkoutView(same), outcome: 'started', duplicateIgnored: true };
  if (session.availability === 'paid')
    return { checkout: session.checkout, outcome: 'alreadyPaid', duplicateIgnored: true };
  const running = checkouts.find((k) => k.token === token && k.status === 'processing');
  if (running) return { checkout: checkoutView(running), outcome: 'started', duplicateIgnored: true };

  const c = contractOf(must(link.contractId, 'Contract'));
  const invoice = must(advanceInvoiceOf(c), 'Invoice');
  const checkout: Checkout = {
    id: `chk-${nextSerial()}`,
    reference: `HH-${c.code}-${String(nextSerial()).slice(-4)}`,
    token,
    contractId: c.id,
    invoiceId: invoice.id,
    amount: session.amount,
    currency: session.currency,
    idempotencyKey,
    status: 'processing',
    createdAt: nowIso()
  };
  checkouts.push(checkout);
  provider.createPayment({
    reference: checkout.reference,
    amount: checkout.amount,
    currency: checkout.currency,
    idempotencyKey,
    description: `${c.code} · ${invoice.code}`,
    testCard: card
  });
  return { checkout: checkoutView(checkout), outcome: 'started', duplicateIgnored: false };
}

/* ---------- handover certificate ---------- */

function handoverStatement(link: PublicLink): L | undefined {
  const lines = documentLines('handoverText', linkValues(link));
  return lines && { en: lines.map((l) => l.en).join(' '), ar: lines.map((l) => l.ar).join(' ') };
}

function handoverSession(link: PublicLink): HandoverSession {
  const p = projectOf(must(link.projectId, 'Project'));
  const client = clientById[p.clientId];
  const tests = checklists.filter((c) => c.projectId === p.id && c.kind === 'testing').flatMap((c) => c.items);
  // Same dates as the warranty lookup: from the signed certificate date, calendar months, end = start + months − 1 day.
  const warranty = p.handover ? warrantyTermsOf(p) : undefined;
  const start = warranty?.start ?? nowIso();
  const months = warranty?.months ?? 12;
  const end = warranty?.end ?? termEnd(dayOf(start), months);
  return {
    company: sellerName(),
    clientName: client.name,
    projectCode: p.code,
    title: p.title,
    address: cityById[client.cityId]?.name ?? { en: '', ar: '' },
    systems: p.systems,
    warrantyStart: start,
    warrantyEnd: end,
    warrantyMonths: months,
    testsPassed: tests.filter((i) => i.state === 'pass').length,
    testsTotal: tests.length,
    blockers: mandatoryTestBlockers(checklists, p.id).length,
    statement: handoverStatement(link),
    certificateCode: p.handover?.signedAt ? p.handover.certificateCode : undefined,
    signedAt: p.handover?.signedAt,
    signedBy: p.handover?.signedBy,
    // The portal texts in force this customer has not accepted yet (none while they are empty).
    ...(!p.handover?.signedAt && consentNeeded(p.clientId).length ? { consent: consentNeeded(p.clientId) } : {}),
    expiresAt: link.expiresAt
  };
}

export function getHandoverSession(token: string): HandoverSession {
  return handoverSession(resolve(token, 'handover'));
}

/**
 * The client signs the certificate. The same mandatory-test rule as staff signing applies (see signHandover), and the
 * same consent as the contract signing page: the portal texts in force not accepted yet are accepted (and recorded)
 * before signing, and kept on the certificate.
 */
export function signHandoverByToken({
  token,
  signerName,
  signatureData,
  userAgent,
  acceptLegal
}: {
  token: string;
  signerName: string;
  signatureData?: string;
  /** Sent by the browser; a backend adds the IP from the request. */
  userAgent?: string;
  acceptLegal?: boolean;
}): HandoverSession {
  const link = resolve(token, 'handover');
  const p = projectOf(must(link.projectId, 'Project'));
  if (!signerName.trim()) throw new Error('portal.sign.nameRequired');
  if (!p.handover?.signedAt) {
    assertTestsPassed(p.id);
    requireConsent(p.clientId, { projectId: p.id }, acceptLegal === true, userAgent);
    signHandover(p.id, signerName.trim(), nowIso(), 12, CLIENT_ACTOR, acceptedInForce(p.clientId));
    if (p.handover) p.handover.signature = signatureData;
    link.usedAt = nowIso();
  }
  return handoverSession(link);
}
