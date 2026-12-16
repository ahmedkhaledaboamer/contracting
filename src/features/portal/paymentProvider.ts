import type { Currency } from '../../types/domain';
import type { GatewayEvent, TestCard } from '../../types/portal';

/**
 * The seam to a card payment gateway. The gateway is not chosen yet, so the portal engine talks only to this
 * interface; swapping in a real one means one new implementation and no change to the engine or the pages.
 */
interface PaymentRequest {
  /** Our checkout reference. The gateway echoes it back in its webhook. */
  reference: string;
  amount: number;
  currency: Currency;
  /** Passed on to the gateway so a retried request never creates a second charge there either. */
  idempotencyKey: string;
  description: string;
  /** Mock only: which test card the customer picked. Real gateways collect card details on their own page. */
  testCard?: TestCard;
}

export interface PaymentProvider {
  /** Starts the payment. The result arrives later through the webhook, never from this call. */
  createPayment(request: PaymentRequest): { status: 'processing'; redirectUrl?: string };
  /** Checks a webhook delivery (signature, shape) and turns it into our event, or throws. */
  handleWebhook(payload: unknown): GatewayEvent;
}

type Deliver = (payload: unknown) => void;

/**
 * Stands in for a gateway. It "charges" the test card and posts the webhook a moment later, once per payment,
 * like a real gateway would. The approved card ends in 4242, the declined one in 0002.
 */
export function createMockPaymentProvider(deliver: () => Deliver, delayMs: number): PaymentProvider {
  let sequence = 0;
  return {
    createPayment(request) {
      sequence += 1;
      const payload: GatewayEvent = {
        eventId: `evt_${request.idempotencyKey}`,
        reference: request.reference,
        amount: request.amount,
        currency: request.currency,
        status: request.testCard === 'declined' ? 'failed' : 'succeeded'
      };
      if (delayMs <= 0) deliver()(payload);
      else setTimeout(() => deliver()(payload), delayMs + (sequence % 3) * 150);
      return { status: 'processing' };
    },
    handleWebhook(payload) {
      // A real provider verifies the signature header here. The mock checks the shape only.
      const e = payload as Partial<GatewayEvent> | null;
      if (
        !e ||
        typeof e.eventId !== 'string' ||
        typeof e.reference !== 'string' ||
        typeof e.amount !== 'number' ||
        typeof e.currency !== 'string' ||
        (e.status !== 'succeeded' && e.status !== 'failed')
      )
        throw new Error('portal.webhook.malformed');
      return e as GatewayEvent;
    }
  };
}
