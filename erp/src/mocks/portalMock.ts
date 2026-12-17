import type { ZodType } from 'zod';
import type { MockImplementation } from '../lib/api';
import type { portalContract } from '../features/portal/repository';
import { portalSchemas } from '../features/portal/schemas';
import {
  completeSigningByToken,
  getHandoverSession,
  getInvoiceView,
  getPaySession,
  submitTransfer,
  getSignView,
  processWebhook,
  sendOtp,
  signHandoverByToken,
  signPageByToken,
  startPayment,
  verifyInvoice,
  verifyOtp
} from '../features/portal/engine';
import { portalLegal } from '../features/settings/legalTexts';
import { MockHttpError } from './createHandlers';
import { requireFeature } from './features';

/** Rejects a malformed request with 422 and the field errors, before it reaches the engine. */
function valid<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fieldErrors = Object.fromEntries(result.error.issues.map((i) => [String(i.path[0] ?? 'body'), i.message]));
  throw new MockHttpError(422, 'validation.invalid', fieldErrors);
}

/** Link problems map to the statuses the pages expect; everything else stays a 409 conflict with its key. */
function publicCall<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'portal.invalid') throw new MockHttpError(404, message);
    if (message === 'portal.expired' || message === 'portal.revoked') throw new MockHttpError(410, message);
    if (message === 'portal.otp.required') throw new MockHttpError(401, message);
    if (message === 'portal.tooMany') throw new MockHttpError(429, message);
    if (message.startsWith('portal.webhook.')) throw new MockHttpError(400, message);
    throw error;
  }
}

export const portalMock: MockImplementation<typeof portalContract> = {
  getSign: (input) =>
    publicCall(() => {
      const { token, session } = valid(portalSchemas.getSign, input);
      return getSignView(token, session);
    }),
  sendOtp: (input) => publicCall(() => sendOtp(valid(portalSchemas.sendOtp, input).token)),
  verifyOtp: (input) =>
    publicCall(() => {
      const { token, code } = valid(portalSchemas.verifyOtp, input);
      return verifyOtp(token, code);
    }),
  signPage: (input) => publicCall(() => signPageByToken(valid(portalSchemas.signPage, input))),
  completeSigning: (input) => publicCall(() => completeSigningByToken(valid(portalSchemas.completeSigning, input))),
  getPay: (input) => publicCall(() => getPaySession(valid(portalSchemas.getPay, input).token)),
  // FIN-12: card payment only while Settings › Features has the online gateway on.
  pay: (input) => {
    requireFeature('onlineGateway');
    return publicCall(() => startPayment(valid(portalSchemas.pay, input)));
  },
  uploadTransfer: (input) => publicCall(() => submitTransfer(valid(portalSchemas.uploadTransfer, input))),
  paymentWebhook: (input) => {
    requireFeature('onlineGateway');
    return publicCall(() => processWebhook(valid(portalSchemas.webhook, input)));
  },
  getInvoice: (input) => publicCall(() => getInvoiceView(valid(portalSchemas.getInvoice, input).token)),
  verifyInvoice: (input) =>
    publicCall(() => {
      const { code, token } = valid(portalSchemas.verifyInvoice, input);
      return verifyInvoice(code, token);
    }),
  getLegal: () => portalLegal(),
  getHandover: (input) => publicCall(() => getHandoverSession(valid(portalSchemas.getHandover, input).token)),
  signHandover: (input) => publicCall(() => signHandoverByToken(valid(portalSchemas.signHandover, input)))
};
