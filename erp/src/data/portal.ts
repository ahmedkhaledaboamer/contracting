import type { Currency } from '../types/domain';
import type { CheckoutStatus, PublicLink, WebhookResult } from '../types/portal';

/** Links sent to customers. The portal engine adds to it; nothing is seeded here. */
export const publicLinks: PublicLink[] = [];

/** A payment started from a pay link and handed to the payment provider. */
export interface Checkout {
  id: string;
  /** Our reference, sent to the provider and echoed back in its webhook. */
  reference: string;
  token: string;
  contractId: string;
  invoiceId: string;
  amount: number;
  currency: Currency;
  /** From the page: a repeated submission with the same key returns this checkout. */
  idempotencyKey: string;
  status: CheckoutStatus;
  createdAt: string;
  paymentId?: string;
  paymentCode?: string;
}

export const checkouts: Checkout[] = [];

/** Webhook events already processed, by event id, so a repeated delivery returns the first result. */
export const webhookEvents = new Map<string, WebhookResult>();
