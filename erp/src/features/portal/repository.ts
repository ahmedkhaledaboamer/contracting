import type {
  GatewayEvent,
  HandoverSession,
  InvoiceVerification,
  InvoiceView,
  OtpView,
  PayStart,
  PaySession,
  SignSession,
  SignView,
  TestCard,
  WebhookResult,
  TransferInput,
  TransferView
} from '../../types/portal';
import type { PortalLegal } from '../settings/legalTexts';
import { createApiClient } from '../../lib/api/client';
import { apiConfig } from '../../lib/api/config';
import { createRepository, read, write } from '../../lib/api';
import { portalKeys } from '../../lib/api/queryKeys';

/**
 * The customer pages' API. It has its own client with no session hooks: it never sends the staff token, never
 * logs anyone out and never redirects to an internal page. The token in the URL is the only credential.
 * Each response carries only what its page shows: no costs, margins, staff notes or other customers.
 */
export const publicApiClient = createApiClient(apiConfig.baseUrl);

export interface SignPageRequest {
  token: string;
  session?: string;
  pageId: string;
  signerName: string;
  method: 'drawn' | 'typed';
  signatureData?: string;
  userAgent?: string;
  /** The portal Terms of Use and Privacy Policy in force, once set: accepted with the first page signed. */
  acceptLegal?: boolean;
}

export const portalContract = {
  getSign: read<SignView, { token: string; session?: string }>('/public/sign/:token'),
  sendOtp: write<OtpView, { token: string }>('POST', '/public/sign/:token/otp', [portalKeys.all]),
  verifyOtp: write<{ session: string }, { token: string; code: string }>('POST', '/public/sign/:token/otp/verify', [
    portalKeys.all
  ]),
  signPage: write<SignSession, SignPageRequest>('POST', '/public/sign/:token', [portalKeys.all]),
  completeSigning: write<SignSession, { token: string; session?: string }>('POST', '/public/sign/:token/complete', [
    portalKeys.all
  ]),
  getPay: read<PaySession, { token: string }>('/public/pay/:token'),
  pay: write<PayStart, { token: string; idempotencyKey: string; card: TestCard }>('POST', '/public/pay/:token', [
    portalKeys.all
  ]),
  /** FIN-12: the customer's proof of a bank transfer; Finance verifies it. */
  uploadTransfer: write<{ transfer: TransferView; duplicateIgnored: boolean }, TransferInput>(
    'POST',
    '/public/pay/:token/transfer',
    [portalKeys.all]
  ),
  /** Called by the payment gateway, never by a page. Idempotent on `eventId`; checks amount and reference. */
  paymentWebhook: write<WebhookResult, GatewayEvent>('POST', '/public/webhooks/payment', [portalKeys.all]),
  /** FIN-10: an invoice staff shared by hand. */
  getInvoice: read<InvoiceView, { token: string }>('/public/invoice/:token'),
  /** The check behind a tax invoice's QR code; the token is an HMAC of the number. */
  verifyInvoice: read<InvoiceVerification, { code: string; token: string }>('/public/verify/invoice/:code/:token'),
  getHandover: read<HandoverSession, { token: string }>('/public/handover/:token'),
  /** The portal Terms of Use and Privacy Policy in force; each only once the company set it. */
  getLegal: read<PortalLegal>('/public/legal'),
  signHandover: write<
    HandoverSession,
    { token: string; signerName: string; signatureData?: string; userAgent?: string; acceptLegal?: boolean }
  >('POST', '/public/handover/:token', [portalKeys.all])
};

export const portalRepository = createRepository(portalContract, publicApiClient);
