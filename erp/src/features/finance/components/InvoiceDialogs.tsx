import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, PrinterIcon, XIcon } from 'lucide-react';
import { creditApplied, paymentMethods, type Invoice, type PaymentMethod } from '../../../types/backoffice';
import { usePermission } from '../../../hooks/usePermission';

import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { useFormat } from '../../../lib/format';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { customerCredit, openBalance, qrDataUrl, invoiceQrPayload, recoverable } from '../../../utils/finance';
import { amountInWords } from '../../../utils/amountInWords';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';

import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { financeRepository } from '../../../features/finance/repository';
import { useClientById, useClientList, useProjectList, useSettings } from '../../../hooks/useLookups';
import { advanceSchema, invoicePaymentSchema, PROOF_ACCEPT, type InvoicePaymentValues } from '../schemas';
import { companyLogoHtml, invoiceFooterHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';
import { formatIban } from '../../settings/rules';
import { useAccountingSettings } from '../../accounting/api';
import { usePayments } from '../../backoffice/api';
import { CreditRequests } from './CreditRequests';

/** Tax invoice with bilingual labels and a QR summary (seller, TRN, total, VAT). */
export function InvoiceDocument({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const clientById = useClientById();
  const { t, i18n } = useTranslation();
  useBothLanguages();
  const f = useFormat();
  const client = invoice ? clientById(invoice.clientId) : null;
  const settings = useAccountingSettings();
  // The seller is the company profile of Settings; the TRN is the one on the accounting (VAT) settings.
  const profile = useCompanyProfile();
  const trn = settings.data?.trn;
  const seller = useMemo(
    () =>
      client ? { name: profile.legalName, address: profile.address, vatNumber: trn || profile.trn, profile } : null,
    [client, profile, trn]
  );
  const taxLabel = 'TRN';
  const { can, user, isExec } = usePermission();
  const gmAbove = useSettings().automation.creditNoteGmAbove;
  const decideCredit = useCommand(financeRepository.decideCreditNote);
  /** Maker-checker: a waiting credit note is decided by Finance, never by whoever raised it. */
  const creditReason = (by: string) =>
    !can('finance', 'approve')
      ? t('common.noPermission')
      : by === user.id
        ? t('finance.blocked.ownRequestHint')
        : undefined;
  /** SAL-02: above the Settings limit only the GM or CEO approves it (anyone in Finance may still reject it). */
  const approveReason = (by: string, total: number) =>
    creditReason(by) ?? (gmAbove > 0 && total > gmAbove && !isExec ? t('finance.cn.needsGm') : undefined);
  /** FIN-05: an issued invoice prints as it was issued, whatever was credited or renamed since. */
  const doc = invoice?.original ?? invoice;
  // A proforma only asks for payment: it is no tax invoice, so it has no tax QR code (FIN-01).
  const proforma = invoice?.status === 'proforma';
  // FIN-05: nor is a draft waiting for approval, or one that was refused.
  const draft = invoice?.status === 'pendingApproval' || invoice?.status === 'rejected';
  const qr = useMemo(
    () =>
      doc && seller && !proforma && !draft
        ? qrDataUrl(invoiceQrPayload(seller.name.en, seller.vatNumber, doc.issueDate, doc.total, doc.vat))
        : '',
    [doc, seller, proforma, draft]
  );

  if (!invoice || !doc || !client || !seller) return <Dialog open={false} onClose={onClose} title="" />;
  const money = (v: number) => f.money(v);
  const both = (key: string, options?: Record<string, unknown>) =>
    `${i18n.getFixedT('en')(key, options)} · ${i18n.getFixedT('ar')(key, options)}`;
  const lines: [string, Record<string, unknown> | undefined, number][] = [
    ['finance.inv.docSubtotal', undefined, doc.net],
    // A zero-rated, exempt or out-of-scope invoice says so on the document instead of showing a rate.
    !invoice.vatTreatment || invoice.vatTreatment === 'standard'
      ? ['finance.inv.docVat', { rate: doc.vatRate }, doc.vat]
      : [`finance.inv.docVatTreatment.${invoice.vatTreatment}`, undefined, doc.vat],
    ['finance.inv.docTotal', undefined, doc.total]
  ];
  const title = proforma ? 'finance.inv.docProforma' : draft ? 'finance.inv.docDraft' : 'finance.inv.docTitle';
  const note = proforma ? 'finance.inv.proformaNote' : draft ? 'finance.inv.draftNote' : '';
  const buyer = invoice.original?.customer ?? { name: client.name, trn: client.trn, address: client.address };
  const items = doc.lines?.length
    ? doc.lines
    : [{ description: `${invoice.label.en} · ${invoice.label.ar}`, qty: 1, unitPrice: doc.net, amount: doc.net }];
  const heads = ['description', 'qty', 'unitPrice', 'amount'];

  const print = () => {
    const buyerLines = [buyer.name.en, buyer.name.ar, buyer.address ?? '', buyer.trn ? `TRN ${buyer.trn}` : ''].filter(
      Boolean
    );
    const parties = `<table><tr><th>${escapeHtml(both('finance.inv.seller'))}</th><th>${escapeHtml(both('finance.inv.buyer'))}</th></tr><tr><td>${sellerHtml({ ...seller.profile, trn: seller.vatNumber }, { licence: both('settings.company.licenceShort') })}</td><td>${buyerLines.map(escapeHtml).join('<br>')}</td></tr></table>`;
    const rows = items
      .map(
        (l) =>
          `<tr><td>${escapeHtml(l.description)}</td><td>${escapeHtml(f.number(l.qty))}</td><td>${escapeHtml(money(l.unitPrice))}</td><td>${escapeHtml(money(l.amount))}</td></tr>`
      )
      .join('');
    const itemTable = `<table><tr>${heads.map((h) => `<th>${escapeHtml(both(`finance.inv.line.${h}`))}</th>`).join('')}</tr>${rows}</table>`;
    const inWords = `<p>${escapeHtml(amountInWords(doc.total, 'en'))}<br><span dir="rtl">${escapeHtml(amountInWords(doc.total, 'ar'))}</span></p>`;
    const totals = lines
      .map(([key, options, v]) => `<tr><th>${escapeHtml(both(key, options))}</th><td>${escapeHtml(money(v))}</td></tr>`)
      .join('');
    const credits = (invoice.creditNotes ?? [])
      .filter(creditApplied)
      .map(
        (c) =>
          `<tr><th>${escapeHtml(both('finance.cn.list'))} ${escapeHtml(c.code)} · ${escapeHtml(c.reason)}</th><td>−${escapeHtml(money(c.total))}</td></tr>`
      )
      .join('');
    printHtml(
      invoice.code,
      f.isRtl,
      `${companyLogoHtml(seller.profile)}<h1>${escapeHtml(both(title))}</h1><p>${escapeHtml(doc.code)} · ${escapeHtml(f.date(doc.issueDate))}</p>${parties}${doc.lines?.length ? `<p>${escapeHtml(invoice.label.en)} · ${escapeHtml(invoice.label.ar)}</p>` : ''}${itemTable}<table>${totals}${credits}</table>${inWords}${note ? `<p>${escapeHtml(both(note))}</p>` : `<p><img src="${qr}" alt="QR" /></p>`}${invoiceFooterHtml(seller.profile)}`
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <span className="font-mono text-sm">{invoice.code}</span>
          <StatusBadge status={invoice.status} />
        </span>
      }
      description={both(title)}
      footer={
        <Button size="sm" icon={<PrinterIcon />} onClick={print}>
          PDF
        </Button>
      }
    >
      <div className="space-y-4 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-line p-3">
            <p className="text-xs text-fg-subtle">{t('finance.inv.seller')}</p>
            <p className="font-medium">{f.l(seller.name)}</p>
            <p className="text-xs text-fg-muted">{f.l(seller.address)}</p>
            <p className="mt-1 font-mono text-xs">
              {taxLabel} {seller.vatNumber}
            </p>
            {seller.profile.iban && (
              <p className="mt-1 text-xs text-fg-muted">
                {seller.profile.bankName} · {t('settings.company.iban')}{' '}
                <span className="font-mono">{formatIban(seller.profile.iban)}</span>
              </p>
            )}
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="text-xs text-fg-subtle">{t('finance.inv.buyer')}</p>
            <p className="font-medium">{f.l(buyer.name)}</p>
            <p className="text-xs text-fg-muted">{client.code}</p>
            {buyer.address && <p className="text-xs text-fg-muted">{buyer.address}</p>}
            {buyer.trn && (
              <p className="mt-1 font-mono text-xs">
                {taxLabel} {buyer.trn}
              </p>
            )}
          </div>
        </div>
        <p className="font-medium">{f.l(invoice.label)}</p>
        {note && <p className="text-xs text-fg-muted">{t(note)}</p>}
        {doc.lines?.length ? (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-xs text-fg-subtle">
                <tr>
                  {heads.map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-medium ${i ? 'text-end' : 'text-start'}`}>
                      {t(`finance.inv.line.${h}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {doc.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2">{l.description}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{f.number(l.qty)}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{money(l.unitPrice)}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{money(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <dl className="min-w-[240px] flex-1 space-y-1.5">
            {lines.map(([key, options, v], i) => (
              <div
                key={key}
                className={`flex justify-between gap-4 ${i === 2 ? 'border-t border-line pt-1.5 font-semibold' : ''}`}
              >
                <dt className="text-fg-muted">{t(key, options)}</dt>
                <dd className="tabular-nums">{money(v)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 text-xs text-fg-subtle">
              <dt>{t('finance.inv.paid')}</dt>
              <dd className="tabular-nums">{money(invoice.paid)}</dd>
            </div>
            {customerCredit(invoice) > 0 && (
              <div className="flex justify-between gap-4 text-xs text-success">
                <dt title={t('finance.cn.customerCreditHint')}>{t('finance.cn.customerCredit')}</dt>
                <dd className="tabular-nums">{money(customerCredit(invoice))}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4 text-xs text-fg-subtle">
              <dt>{t('finance.inv.due')}</dt>
              <dd>{f.date(invoice.dueDate)}</dd>
            </div>
          </dl>
          {qr && (
            <div className="rounded-lg bg-white p-1.5">
              <img src={qr} alt={t('finance.inv.qr')} className="size-32" />
            </div>
          )}
        </div>
        <p className="text-xs text-fg-muted">{amountInWords(doc.total, f.isRtl ? 'ar' : 'en')}</p>
        {invoice.voided && (
          <div className="rounded-lg border border-danger/40 bg-danger/5 p-3 text-xs">
            <p className="font-medium text-danger">{t('finance.void.banner')}</p>
            <p className="text-fg-muted">
              {f.date(invoice.voided.at)} · {invoice.voided.reason}
            </p>
          </div>
        )}
        <CreditRequests invoice={invoice} />
        {invoice.creditNotes?.length ? (
          <div className="rounded-lg border border-line p-3">
            <p className="mb-1.5 text-xs text-fg-subtle">{t('finance.cn.list')}</p>
            <ul className="space-y-1.5">
              {invoice.creditNotes.map((c) => {
                const status = c.status ?? 'approved';
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-xs">{c.code}</span>
                      <StatusBadge status={status} />
                      <span>
                        {f.date(c.date)} · {c.reason}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`tabular-nums ${status === 'approved' ? '' : 'text-fg-subtle line-through'}`}>
                        −{money(c.total)}
                      </span>
                      {status === 'pendingApproval' && (
                        <>
                          <Button
                            size="xs"
                            variant="primary"
                            icon={<CheckIcon />}
                            disabledReason={approveReason(c.by, c.total)}
                            loading={decideCredit.isPending}
                            onClick={() =>
                              decideCredit.mutate(
                                { id: invoice.id, noteId: c.id, approve: true },
                                {
                                  onSuccess: () => toast.success(t('finance.cn.approved', { code: c.code })),
                                  onError: (error) => toast.error(errorText(t, error))
                                }
                              )
                            }
                          >
                            {t('approvals.approve')}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            icon={<XIcon />}
                            disabledReason={creditReason(c.by)}
                            disabled={decideCredit.isPending}
                            onClick={() =>
                              decideCredit.mutate(
                                { id: invoice.id, noteId: c.id, approve: false },
                                {
                                  onSuccess: () => toast.success(t('finance.cn.rejected', { code: c.code })),
                                  onError: (error) => toast.error(errorText(t, error))
                                }
                              )
                            }
                          >
                            {t('approvals.reject')}
                          </Button>
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** A customer payment on an invoice, or (`advance`) one with no invoice yet, kept as the customer's advance (FIN-06). */
export function PaymentDialog({
  invoice,
  advance = false,
  onClose
}: {
  invoice: Invoice | null;
  advance?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const pay = useCommand(financeRepository.recordPayment);
  const clients = useClientList();
  // Receipts recorded but not verified yet already cover part of the balance; the server refuses paying it twice.
  const { data: allPayments } = usePayments();
  const awaiting = invoice
    ? (allPayments ?? [])
        .filter((p) => p.invoiceId === invoice.id && p.direction === 'in' && p.status === 'pending')
        .reduce((sum, p) => sum + p.amount, 0)
    : 0;
  // ACC-07: on a written-off invoice, what may still come in lowers the bad debts.
  const recover = invoice ? recoverable(invoice, allPayments ?? []) : 0;
  const due = invoice ? recover || Math.max(0, openBalance(invoice) - awaiting) : 0;
  const projects = useProjectList();
  /** Methods Finance accepts (Settings › Finance & tax); the API refuses the others on a new receipt. */
  const accepted = useSettings().finance.paymentMethods;
  const methods = paymentMethods.filter((m) => accepted[m] !== false);
  const [pending, setPending] = useState<InvoicePaymentValues | null>(null);
  const active = invoice !== null || advance;
  /** FIN-07: the bounced cheques a new cheque can stand in for. */
  const bounced = (allPayments ?? []).filter(
    (p) => p.cheque?.status === 'bounced' && (!invoice || p.clientId === invoice.clientId)
  );
  /** One key per payment being entered: a retry or double submit of it is recognised by the server. */
  const [idempotencyKey, setIdempotencyKey] = useState(() => globalThis.crypto.randomUUID());
  const close = () => {
    setPending(null);
    setIdempotencyKey(globalThis.crypto.randomUUID());
    onClose();
  };
  const confirm = () => {
    if (!active || !pending) return;
    pay.mutate(
      {
        ...(invoice
          ? { invoiceId: invoice.id }
          : { clientId: pending.clientId, projectId: pending.projectId || undefined }),
        amount: pending.amount,
        method: pending.method as PaymentMethod,
        reference: pending.reference,
        proof: pending.proof,
        ...(pending.method === 'cheque'
          ? {
              cheque: {
                number: pending.chequeNumber,
                bank: pending.chequeBank,
                dueDate: pending.chequeDue,
                replacesId: pending.replacesId || undefined
              }
            }
          : {}),
        idempotencyKey
      },
      {
        onSuccess: ({ payment, duplicateIgnored }) => {
          if (duplicateIgnored)
            toast.info(t('finance.pay.duplicateIgnored'), {
              description: t('finance.pay.duplicateBody', { code: payment.code })
            });
          else
            toast.success(t('finance.pay.recorded', { code: payment.code }), {
              description: t('finance.pay.toVerify')
            });
          close();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };
  return (
    <>
      <FormDialog
        open={active && pending === null}
        onClose={close}
        title={t(advance ? 'finance.adv.record' : 'finance.pay.record')}
        description={
          invoice
            ? [
                invoice.code,
                t('finance.pay.balance', { v: f.money(openBalance(invoice)) }),
                ...(awaiting > 0 ? [t('finance.pay.awaitingVerify', { v: f.money(awaiting) })] : [])
              ].join(' · ')
            : t('finance.adv.hint')
        }
        submitLabel={t('finance.pay.record')}
        busy={pay.isPending}
        schema={(advance ? advanceSchema : invoicePaymentSchema(due)) as ReturnType<typeof invoicePaymentSchema>}
        serverError={pay.error}
        initial={
          pending
            ? {
                amount: String(pending.amount),
                method: pending.method,
                reference: pending.reference,
                clientId: pending.clientId ?? '',
                chequeNumber: pending.chequeNumber,
                chequeBank: pending.chequeBank,
                chequeDue: pending.chequeDue,
                replacesId: pending.replacesId,
                proof: JSON.stringify(pending.proof)
              }
            : { amount: invoice && due > 0 ? String(due) : '', method: methods[0] ?? 'bank' }
        }
        fields={[
          ...(advance
            ? [
                {
                  name: 'clientId',
                  label: t('finance.inv.client'),
                  type: 'select' as const,
                  required: true,
                  full: true,
                  options: clients.map((c) => ({ value: c.id, label: `${c.code} · ${f.l(c.name)}` }))
                },
                {
                  name: 'projectId',
                  label: t('finance.adv.project'),
                  type: 'select' as const,
                  full: true,
                  hint: t('finance.adv.projectHint'),
                  options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }))
                }
              ]
            : []),
          {
            name: 'amount',
            label: t('finance.pay.amount'),
            type: 'amount',
            required: true,
            hint: advance ? undefined : t('finance.pay.partialHint')
          },
          {
            name: 'method',
            label: t('finance.pay.method'),
            type: 'select',
            required: true,
            options: methods.map((m) => ({ value: m, label: t(`finance.method.${m}`) }))
          },
          { name: 'reference', label: t('finance.pay.reference'), required: true, full: true },
          {
            name: 'chequeNumber',
            label: t('finance.chq.number'),
            required: true,
            showWhen: (v) => v.method === 'cheque'
          },
          { name: 'chequeBank', label: t('finance.chq.bank'), required: true, showWhen: (v) => v.method === 'cheque' },
          {
            name: 'chequeDue',
            label: t('finance.chq.due'),
            type: 'date',
            required: true,
            showWhen: (v) => v.method === 'cheque'
          },
          ...(bounced.length
            ? [
                {
                  name: 'replacesId',
                  label: t('finance.chq.replaces'),
                  type: 'select' as const,
                  options: bounced.map((p) => ({
                    value: p.id,
                    label: `${p.cheque?.number ?? ''} · ${p.cheque?.bank ?? ''} · ${f.money(p.amount)}`
                  })),
                  showWhen: (v: Record<string, string | string[]>) => v.method === 'cheque'
                }
              ]
            : []),
          {
            name: 'proof',
            label: t('finance.pay.proof'),
            type: 'file',
            accept: PROOF_ACCEPT,
            required: true,
            full: true,
            hint: t('finance.pay.proofHint')
          }
        ]}
        onSubmit={(v: InvoicePaymentValues) => setPending(v)}
      />
      <ConfirmDialog
        open={active && pending !== null}
        onClose={() => setPending(null)}
        onConfirm={confirm}
        tone="primary"
        title={t('finance.pay.confirmTitle')}
        description={
          invoice
            ? t('finance.pay.confirmBody', { amount: f.money(pending?.amount ?? 0), code: invoice.code })
            : t('finance.adv.confirmBody', { amount: f.money(pending?.amount ?? 0) })
        }
        confirmLabel={t('finance.pay.confirmAction')}
      />
    </>
  );
}
