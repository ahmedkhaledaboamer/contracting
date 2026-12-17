import type { Currency, L, SystemId } from './domain';
import type { ContractDocument } from './records';

/* ---------- Customer links: the only way a customer reaches the system ---------- */

export type LinkKind = 'sign' | 'pay' | 'handover' | 'invoice';
/**
 * B2B clients get an email. B2C clients get an SMS while Settings › Features has SMS on; otherwise (INT-01 / FIN-10)
 * "whatsapp": nothing is sent, staff share the prepared text by hand in WhatsApp (wa.me) and press send themselves.
 */
export type LinkChannel = 'sms' | 'email' | 'whatsapp';
export type LinkStatus = 'active' | 'used' | 'revoked' | 'expired';

/** Optional SMS code a customer enters before seeing the documents. */
interface OtpState {
  /** The mock keeps the code itself; a backend would keep only a hash of it. */
  code?: string;
  sentAt?: string;
  attemptsLeft: number;
  resendsLeft: number;
  /** Proof of a verified code, held by the customer's browser for this link. */
  sessions: string[];
}

/** A link sent to the customer. Holding the token is the only access the customer has. */
export interface PublicLink {
  /** Long and random: 128 bits, so it cannot be guessed. */
  token: string;
  kind: LinkKind;
  contractId?: string;
  projectId?: string;
  /** FIN-10: the invoice an `invoice` link shows. */
  invoiceId?: string;
  channel: LinkChannel;
  recipient: string;
  sentBy: string;
  sentAt: string;
  expiresAt: string;
  /** When the link did its job: signing completed, installment paid or certificate signed. */
  usedAt?: string;
  revokedAt?: string;
  revokedBy?: string;
  otp?: OtpState;
}

/** What staff see about a link. */
export interface PublicLinkSummary {
  kind: LinkKind;
  channel: LinkChannel;
  recipient: string;
  sentAt: string;
  expiresAt: string;
  usedAt?: string;
  status: LinkStatus;
  otpRequired: boolean;
  /** App path the customer opens, e.g. /sign/abc123. */
  path: string;
  message: L;
}

/* ---------- /public/sign/:token ---------- */

interface SignPageView {
  id: string;
  document: ContractDocument;
  label: L;
  signedAt?: string;
  signedBy?: string;
  version?: number;
}

/** The quotation and contract as the customer sees them: prices and scope, never costs or margins. */
export interface SignSession {
  company: L;
  clientName: L;
  title: L;
  quotationCode: string;
  quotationVersion: number;
  contractCode: string;
  contractVersion: number;
  currency: Currency;
  lines: { system: SystemId; amount: number }[];
  scope: { name: L; qty: number; system: SystemId }[];
  net: number;
  vatRate: number;
  vat: number;
  total: number;
  installments: { label: L; percent: number; amount: number }[];
  warrantyMonths: number;
  /** Contract terms, one per line, from the default document template (Settings › Templates); built-in text when absent. */
  terms?: L[];
  /** Quotation validity and exclusions, one per line, from the default document template. */
  quotationTerms?: L[];
  pages: SignPageView[];
  status: 'pending' | 'completed';
  completedAt?: string;
  expiresAt: string;
  /** Set once signing is completed: the payment page for the first installment. */
  payToken?: string;
  /** The portal Terms of Use / Privacy Policy in force this customer has not accepted yet (absent: nothing to accept). */
  consent?: { kind: 'portalTerms' | 'portalPrivacy'; version: number }[];
}

export interface OtpView {
  /** Where the code goes: the phone by SMS, or the client's email while SMS is off (Settings › Features). */
  maskedPhone?: string;
  maskedEmail?: string;
  sentAt?: string;
  attemptsLeft: number;
  resendsLeft: number;
  /** Mock only, so the demo can be completed without a phone. A backend never returns the code. */
  demoCode?: string;
}

/** Before the code is verified the customer sees only who is asking, not the documents. */
export type SignView =
  { step: 'otp'; company: L; expiresAt: string; otp: OtpView } | { step: 'document'; session: SignSession };

/* ---------- /public/pay/:token ---------- */

type PayAvailability = 'open' | 'paid' | 'locked';
export type CheckoutStatus = 'processing' | 'succeeded' | 'failed';

export interface CheckoutView {
  reference: string;
  status: CheckoutStatus;
  amount: number;
  currency: Currency;
  /** The receipt reference, once the payment is recorded. */
  paymentCode?: string;
}

export interface PaySession {
  company: L;
  clientName: L;
  contractCode: string;
  invoiceCode?: string;
  label: L;
  percent: number;
  currency: Currency;
  net: number;
  vat: number;
  amount: number;
  dueDate?: string;
  availability: PayAvailability;
  expiresAt: string;
  /** For a locked link: how many pages still need a signature. */
  pagesLeft: number;
  /** The latest checkout started from this link, so a reopened page shows its state. */
  checkout?: CheckoutView;
  /** FIN-12: card payment through the gateway, only while Settings › Features has it on. */
  onlinePayment: boolean;
  /** Without the gateway: the company's bank details and the reference to quote; Finance verifies the transfer. */
  bankTransfer?: BankTransferDetails;
  /** FIN-12: the latest transfer the customer uploaded here, and whether Finance verified it. */
  transfer?: TransferView;
}

export interface TransferView {
  code: string;
  amount: number;
  status: 'pending' | 'verified' | 'failed' | 'refunded';
  at?: string;
}

export interface TransferInput {
  token: string;
  amount: number;
  reference?: string;
  proof: { name: string; type: string; size: number; dataUrl: string };
  idempotencyKey: string;
}

export interface BankTransferDetails {
  accountName: L;
  bankName: string;
  iban: string;
  swift: string;
  reference: string;
}

/** Test cards on the mock checkout: one is approved, one is declined. */
export type TestCard = 'approved' | 'declined';

export interface PayStart {
  checkout?: CheckoutView;
  outcome: 'started' | 'alreadyPaid';
  /** True when this request repeated an earlier one: nothing new was charged. */
  duplicateIgnored: boolean;
}

/** What a payment gateway posts to the webhook, after the provider has checked its signature. */
export interface GatewayEvent {
  /** Unique per delivery attempt group; repeated deliveries carry the same id. */
  eventId: string;
  /** The checkout reference we gave the gateway. */
  reference: string;
  amount: number;
  currency: Currency;
  status: 'succeeded' | 'failed';
}

export interface WebhookResult {
  accepted: boolean;
  duplicateIgnored: boolean;
  status: CheckoutStatus;
}

/* ---------- /public/invoice/:token ---------- */

/** FIN-10: one invoice as issued, and what is still owed on it. */
export interface InvoiceView {
  company: L;
  trn?: string;
  clientName: L;
  code: string;
  label: L;
  issueDate: string;
  dueDate: string;
  currency: Currency;
  net: number;
  vatRate: number;
  vat: number;
  total: number;
  balance: number;
  lines?: { description: string; qty: number; unitPrice: number; amount: number }[];
  bankTransfer: BankTransferDetails;
  expiresAt: string;
}

/* ---------- /public/verify/invoice/:code/:token ---------- */

/** valid; cancelled (voided); credited (an approved credit note against it). */
export type InvoiceVerificationStatus = 'valid' | 'cancelled' | 'credited';

/** The public check behind a tax invoice's QR code: what the QR prints, its status, and no customer data. */
export interface InvoiceVerification {
  seller: L;
  sellerTrn: string;
  code: string;
  issueDate: string;
  currency: Currency;
  /** As issued: credit notes never change these. */
  total: number;
  vat: number;
  status: InvoiceVerificationStatus;
  /** Total of the approved credit notes against it. */
  credited: number;
  /** "E*** T*** L***" */
  customer: L;
  /** Whether the stored PDF still has the SHA-256 kept at issue; null when none was made. */
  pdf: 'match' | 'altered' | null;
}

/* ---------- /public/handover/:token ---------- */

export interface HandoverSession {
  company: L;
  clientName: L;
  projectCode: string;
  title: L;
  address: L;
  systems: SystemId[];
  warrantyStart: string;
  warrantyEnd: string;
  warrantyMonths: number;
  testsPassed: number;
  testsTotal: number;
  /** Mandatory tests not passed yet; the certificate cannot be signed while this is above zero. */
  blockers: number;
  /** What the customer confirms by signing, from the default handover template; built-in text when absent. */
  statement?: L;
  certificateCode?: string;
  signedAt?: string;
  signedBy?: string;
  /** The portal Terms of Use / Privacy Policy in force this customer has not accepted yet (absent: nothing to accept). */
  consent?: { kind: 'portalTerms' | 'portalPrivacy'; version: number }[];
  expiresAt: string;
}
