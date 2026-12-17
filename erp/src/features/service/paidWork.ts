import type { Ticket, TicketQuote, TicketQuoteLine } from '../../types/backoffice';
import type { L } from '../../types/domain';
import { invoices, tickets } from '../../data/finance';
import { financeSettings, nextCode } from '../../data/settings';
import { roleOfUser } from '../../lib/permissions';
import { must, nextSerial } from '../engineUtils';

/* SRV-01: the price of work on a ticket that no warranty or maintenance contract covers. */

const VAT = 5;
const round2 = (n: number) => Math.round(n * 100) / 100;
const now = () => new Date().toISOString();

const log = (t: Ticket, actorId: string, action: L) =>
  t.history.unshift({ id: `th-${nextSerial()}`, time: now(), actorId, action });

function openTicket(id: string): Ticket {
  const t = must(
    tickets.find((x) => x.id === id),
    'Ticket'
  );
  if (t.status === 'resolved' || t.status === 'closed') throw new Error('svc.rules.alreadyResolved');
  return t;
}

/** Labour, parts and transport with what they cost. It waits for the GM or CEO; editing it asks again. */
export function setTicketQuote(id: string, lines: TicketQuoteLine[], actorId: string): Ticket {
  const t = openTicket(id);
  if (t.quote?.status === 'accepted') throw new Error('svc.quote.accepted');
  const sum = (key: 'unitPrice' | 'unitCost') => round2(lines.reduce((s, l) => s + l.qty * l[key], 0));
  const net = sum('unitPrice');
  if (!(net > 0)) throw new Error('svc.quote.empty');
  const vat = round2((net * VAT) / 100);
  t.quote = {
    code: `${t.code}-Q`,
    lines: lines.map((l) => ({ ...l, description: l.description.trim() })),
    net,
    vatRate: VAT,
    vat,
    total: round2(net + vat),
    cost: sum('unitCost'),
    status: 'pendingApproval',
    by: actorId,
    at: now()
  };
  log(t, actorId, { en: 'Price sent for approval', ar: 'أُرسل السعر للاعتماد' });
  return t;
}

/** The GM or CEO, never whoever prepared it. */
export function decideTicketQuote(id: string, approve: boolean, actorId: string, reason = ''): Ticket {
  const t = openTicket(id);
  const role = roleOfUser(actorId);
  if (t.quote?.status !== 'pendingApproval' || (role !== 'ceo' && role !== 'gm'))
    throw new Error('svc.quote.notPending');
  if (t.quote.by === actorId) throw new Error('svc.quote.own');
  const note = reason.trim();
  if (!approve && note.length < 3) throw new Error('svc.quote.reason');
  t.quote = { ...t.quote, status: approve ? 'approved' : 'returned', decidedBy: actorId, decidedAt: now(), note };
  log(
    t,
    actorId,
    approve
      ? { en: 'Price approved', ar: 'اعتُمد السعر' }
      : { en: `Price returned: ${note}`, ar: `أُعيد السعر: ${note}` }
  );
  return t;
}

/** The customer's answer and how it was given. Accepting raises the invoice, which Accounts approve. */
export function answerTicketQuote(id: string, accepted: boolean, note: string, actorId: string): Ticket {
  const t = openTicket(id);
  const q = t.quote;
  if (q?.status !== 'approved') throw new Error('svc.quote.notApproved');
  if ((note ?? '').trim().length < 3) throw new Error('svc.quote.evidence');
  const next: TicketQuote = {
    ...q,
    status: accepted ? 'accepted' : 'refused',
    answeredBy: actorId,
    answeredAt: now(),
    note: note.trim()
  };
  if (accepted) {
    next.invoiceId = `inv-${nextSerial()}`;
    invoices.unshift({
      id: next.invoiceId,
      code: nextCode('invoiceDraft'),
      projectId: t.projectId,
      clientId: t.clientId,
      kind: 'service',
      label: { en: `Paid service ${t.code}`, ar: `خدمة مدفوعة ${t.code}` },
      currency: 'AED',
      net: q.net,
      vatTreatment: 'standard',
      vatRate: q.vatRate,
      vat: q.vat,
      total: q.total,
      paid: 0,
      status: 'pendingApproval',
      issueDate: now(),
      dueDate: new Date(Date.now() + financeSettings.invoiceDueDays * 86_400_000).toISOString()
    });
  }
  t.quote = next;
  log(
    t,
    actorId,
    accepted
      ? { en: 'Customer accepted the price', ar: 'وافق العميل على السعر' }
      : { en: 'Customer refused the price', ar: 'رفض العميل السعر' }
  );
  return t;
}

/** Not charging for uncovered work, with the reason. */
export function waiveTicketQuote(id: string, reason: string, actorId: string): Ticket {
  const t = openTicket(id);
  if (t.quote?.status === 'accepted') throw new Error('svc.quote.accepted');
  const note = reason?.trim() ?? '';
  if (note.length < 3) throw new Error('svc.quote.reason');
  t.quote = {
    ...(t.quote ?? {
      code: `${t.code}-Q`,
      lines: [],
      net: 0,
      vatRate: 0,
      vat: 0,
      total: 0,
      cost: 0,
      by: actorId,
      at: now()
    }),
    status: 'waived',
    answeredBy: actorId,
    answeredAt: now(),
    note
  };
  log(t, actorId, { en: `Not charged: ${note}`, ar: `بدون مقابل: ${note}` });
  return t;
}
