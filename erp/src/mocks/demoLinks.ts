import type { LinkKind, PublicLink } from '../types/portal';
import { contracts } from '../data/chain';
import { clientById } from '../data/clients';
import { projects } from '../data/projects';
import { publicLinks } from '../data/portal';
import { invoices } from '../data/finance';
import { issued, openBalance } from '../utils/finance';
import { projectGate } from '../features/handoff/gate';
import { daysFromNow } from '../lib/dates';

/**
 * Fixed customer links for the demo. The mock API lives in the browser tab's memory, so a link created by
 * "Send link" exists only in that tab. These are re-created on every load, so /sign/demo-sign, /pay/demo-pay
 * /handover/demo-handover and /invoice/demo-invoice open in any tab. A real backend makes every sent link work like this.
 */
const DEMO_TOKENS = {
  sign: 'demo-sign',
  pay: 'demo-pay',
  handover: 'demo-handover',
  invoice: 'demo-invoice'
} as const;

function add(
  kind: LinkKind,
  token: string,
  clientId: string,
  target: Pick<PublicLink, 'contractId' | 'projectId' | 'invoiceId'>
) {
  if (publicLinks.some((l) => l.token === token)) return;
  const client = clientById[clientId];
  const contact = client.contacts[0];
  const sms = client.type === 'individual';
  publicLinks.push({
    token,
    kind,
    ...target,
    channel: sms ? 'sms' : 'email',
    recipient: (sms ? contact?.phone : contact?.email) ?? '',
    sentBy: 'emp-4',
    sentAt: new Date().toISOString(),
    expiresAt: daysFromNow(30)
  });
}

export function seedDemoLinks(): void {
  const toSign = contracts.find((c) => c.status === 'draft');
  if (toSign) {
    add('sign', DEMO_TOKENS.sign, toSign.clientId, { contractId: toSign.id });
    toSign.status = 'signaturePending';
  }

  const toPay = contracts.find(
    (c) => c.status === 'signed' && !projectGate(c).firstPaymentVerified && projectGate(c).advanceInvoiceId
  );
  if (toPay) add('pay', DEMO_TOKENS.pay, toPay.clientId, { contractId: toPay.id });

  const toHandOver = projects.find((p) => p.status === 'handover' && !p.handover?.signedAt);
  if (toHandOver) add('handover', DEMO_TOKENS.handover, toHandOver.clientId, { projectId: toHandOver.id });

  const toShow = invoices.find((i) => issued(i) && openBalance(i) > 0) ?? invoices.find((i) => issued(i));
  if (toShow) add('invoice', DEMO_TOKENS.invoice, toShow.clientId, { invoiceId: toShow.id });
}
