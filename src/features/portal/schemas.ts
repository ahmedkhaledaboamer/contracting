import { z } from 'zod';

/**
 * Shapes of everything a customer page (or the payment gateway) sends. The mock layer checks each request with
 * these before it reaches the engine, as a backend would, and the pages reuse them for their own checks.
 */

const token = z.string().min(8).max(128);
const session = z.string().min(8).max(128).optional();

export const otpCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'portal.otp.format') });

export const portalSchemas = {
  getSign: z.object({ token, session }),
  sendOtp: z.object({ token }),
  verifyOtp: z.object({ token }).merge(otpCodeSchema),
  signPage: z
    .object({
      token,
      session,
      pageId: z.string().min(1).max(40),
      signerName: z.string().trim().min(2, 'portal.sign.nameRequired').max(120),
      method: z.enum(['drawn', 'typed']),
      signatureData: z.string().startsWith('data:image/png;base64,').max(400_000).optional(),
      userAgent: z.string().max(300).optional(),
      acceptLegal: z.boolean().optional()
    })
    .refine((v) => v.method === 'typed' || Boolean(v.signatureData), {
      message: 'portal.sign.signatureRequired',
      path: ['signatureData']
    }),
  completeSigning: z.object({ token, session }),
  getPay: z.object({ token }),
  pay: z.object({ token, idempotencyKey: z.string().min(16).max(80), card: z.enum(['approved', 'declined']) }),
  uploadTransfer: z.object({
    token,
    amount: z.number().positive(),
    reference: z.string().max(80).optional(),
    proof: z.object({
      name: z.string().min(1),
      type: z.string(),
      size: z.number().int().positive(),
      dataUrl: z.string()
    }),
    idempotencyKey: z.string().min(16).max(80)
  }),
  webhook: z.object({
    eventId: z.string().min(8).max(120),
    reference: z.string().min(4).max(80),
    amount: z.number().positive(),
    currency: z.literal('AED'),
    status: z.enum(['succeeded', 'failed'])
  }),
  getInvoice: z.object({ token }),
  verifyInvoice: z.object({ code: z.string().regex(/^[A-Za-z0-9-]{1,64}$/), token }),
  getHandover: z.object({ token }),
  signHandover: z.object({
    token,
    signerName: z.string().trim().min(2, 'portal.sign.nameRequired').max(120),
    signatureData: z.string().startsWith('data:image/png;base64,').max(400_000).optional(),
    userAgent: z.string().max(300).optional(),
    acceptLegal: z.boolean().optional()
  })
};

/** Staff inputs for the link actions. */
export const verbalAcceptanceSchema = z.object({ note: z.string().trim().max(500) });
