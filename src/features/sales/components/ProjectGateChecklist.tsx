import { useTranslation } from 'react-i18next';
import { CircleCheckIcon, CircleDashedIcon } from 'lucide-react';
import type { Contract } from '../../../types/records';
import type { Invoice, Payment } from '../../../types/backoffice';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useQuotationList } from '../../../hooks/useLookups';

function Check({ done, label, detail }: { done: boolean; label: string; detail?: string }) {
  const Icon = done ? CircleCheckIcon : CircleDashedIcon;
  return (
    <li className="flex items-start gap-2.5 px-3 py-2.5">
      <Icon className={cn('mt-0.5 size-4 shrink-0', done ? 'text-success' : 'text-fg-subtle')} aria-hidden />
      <div className="min-w-0">
        <p className={cn('font-medium', done ? 'text-fg' : 'text-fg-muted')}>{label}</p>
        {detail && <p className="mt-0.5 text-xs text-fg-subtle">{detail}</p>}
      </div>
    </li>
  );
}

/**
 * What a contract needs before it can become a project: every page signed, and the first installment
 * paid and verified by Finance. The figures come from the server's gate, so the screen never re-decides the rule.
 */
export function ProjectGateChecklist({
  contract,
  invoices,
  payments
}: {
  contract: Contract;
  invoices: Invoice[];
  payments: Payment[];
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const quotations = useQuotationList();
  const gate = contract.gate;
  if (!gate) return null;
  const quotation = quotations.find((q) => q.id === contract.quotationId);
  // Each signed page names its document and version, so "v1" next to a signature is never ambiguous.
  const docRef = (doc: 'quotation' | 'contract', version?: number) =>
    t('contracts.signed.docVersion', {
      doc: doc === 'quotation' ? (quotation?.code ?? contract.quotationCode) : contract.code,
      n: f.number(version ?? (doc === 'quotation' ? (quotation?.version ?? 1) : contract.version))
    });
  const invoice = invoices.find((i) => i.id === gate.advanceInvoiceId);
  const receipts = invoice ? payments.filter((p) => p.invoiceId === invoice.id) : [];
  const awaiting = receipts.some((p) => p.status === 'pending');
  // The heading says where the payment stands, not what the gate needs: never "verified" while Finance is checking.
  const partial = invoice !== undefined && receipts.some((p) => p.status === 'verified') && !gate.firstPaymentVerified;
  const paymentLabel = gate.firstPaymentVerified
    ? t('contracts.gate.payment')
    : !invoice
      ? t('contracts.gate.paymentNotInvoiced')
      : awaiting
        ? partial
          ? t('contracts.gate.paymentPartialReview')
          : t('contracts.gate.paymentAwaiting')
        : t('contracts.gate.paymentDue');
  const paymentDetail = !invoice
    ? t('contracts.gate.noInvoice')
    : gate.firstPaymentVerified
      ? t('contracts.gate.verifiedDetail', { code: invoice.code })
      : awaiting
        ? t('contracts.gate.awaitingDetail', { code: invoice.code })
        : t('contracts.gate.unpaidDetail', {
            code: invoice.code,
            amount: f.money(invoice.total)
          });

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-fg-subtle">{t('contracts.gate.title')}</p>
        <StatusBadge status={gate.ready ? 'ready' : 'blocked'} />
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        <Check
          done={gate.pagesSigned === gate.pagesTotal && gate.pagesTotal > 0}
          label={t('contracts.gate.pages', { n: f.number(gate.pagesSigned), total: f.number(gate.pagesTotal) })}
        />
        <Check done={gate.firstPaymentVerified} label={paymentLabel} detail={paymentDetail} />
      </ul>

      {/* What the customer's signature covers: this contract version, this quotation version, built on this BOQ. */}
      <dl className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface-2/40 p-2 text-xs">
        <div>
          <dt className="text-fg-subtle">{t('contracts.signed.contract')}</dt>
          <dd className="font-medium">{docRef('contract')}</dd>
        </div>
        <div>
          <dt className="text-fg-subtle">{t('contracts.signed.quotation')}</dt>
          <dd className="font-medium">{docRef('quotation')}</dd>
        </div>
        <div>
          <dt className="text-fg-subtle">{t('contracts.signed.boq')}</dt>
          <dd className="font-medium">
            {quotation?.boqCode
              ? t('contracts.signed.docVersion', { doc: quotation.boqCode, n: f.number(quotation.boqVersion ?? 1) })
              : '—'}
          </dd>
        </div>
        <p className="col-span-3 text-fg-subtle">{t('contracts.signed.covers')}</p>
      </dl>

      {/* Read-only: the customer signs through their link. Staff see progress, never sign for them. */}
      {(['quotation', 'contract'] as const).map((doc) => (
        <div key={doc}>
          <p className="pb-1 pt-2 text-xs font-medium text-fg-subtle">{t(`portal.doc.kind.${doc}`)}</p>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {contract.pages
              .filter((page) => page.document === doc)
              .map((page) => (
                <li key={page.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate">{f.l(page.label)}</span>
                    {page.signedAt && (
                      <span className="block text-xs text-fg-subtle">
                        {t('contracts.pages.signedBy', { name: page.signedBy ?? '—', date: f.date(page.signedAt) })}
                        {page.method && ` · ${t(`contracts.pages.method.${page.method}`)}`}
                        {` · ${docRef(page.document, page.version)}`}
                      </span>
                    )}
                  </span>
                  <StatusBadge status={page.signedAt ? 'signed' : 'notSigned'} />
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
