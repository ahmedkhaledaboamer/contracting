import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { type Payment, isAdvance, leftOf } from '../../../../types/backoffice';
import { useFormat } from '../../../../lib/format';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useInvoices, useBills } from '../../../backoffice/api';
import { useBankAccountField } from '../../../accounting/components/useBankAccountField';
import { useClientById, useSupplierById, useEmployeeById } from '../../../../hooks/useLookups';
import { type RecordField, type RecordLink, RecordDetails } from '../../../../components/ui/RecordDetails';
import { paymentStatusKey } from './shared';

/** One payment: party, invoice or bill, amount, method, the approval and verification trail, and its proof. */
export function PaymentDetails({
  payment: p,
  onClose,
  onProof,
  children
}: {
  payment: Payment;
  onClose: () => void;
  onProof: (p: Payment) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const supplierById = useSupplierById();
  const employeeOf = useEmployeeById();
  const invoices = useInvoices();
  const bills = useBills();
  const invoice = p.invoiceId ? invoices.data?.find((i) => i.id === p.invoiceId) : undefined;
  const bill = p.billId ? bills.data?.find((b) => b.id === p.billId) : undefined;
  const bank = useBankAccountField();
  const person = (id?: string, at?: string) =>
    id ? `${f.l(employeeOf(id)?.name) || id}${at ? ` · ${f.date(at)}` : ''}` : undefined;
  const party = p.clientId
    ? f.l(clientById(p.clientId)?.name)
    : p.supplierId
      ? f.l(supplierById(p.supplierId)?.name)
      : '—';
  const key = paymentStatusKey(p);
  const fields: RecordField[] = [
    { label: t('finance.pay.date'), value: f.date(p.date) },
    { label: t('finance.pay.direction'), value: t(`finance.pay.${p.direction}`) },
    { label: t('finance.pay.party'), value: party },
    { label: t('finance.pay.amount'), value: f.money(p.amount) },
    ...(p.fx
      ? [
          {
            label: t('finance.fx.original'),
            value: t('finance.fx.atRate', {
              amount: `${p.fx.currency} ${f.number(p.fx.amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              rate: f.number(p.fx.rate, { maximumFractionDigits: 6 })
            })
          },
          ...(p.fx.cleared !== undefined
            ? [{ label: t('finance.fx.difference'), value: f.money(p.amount - p.fx.cleared) }]
            : [])
        ]
      : []),
    { label: t('finance.pay.method'), value: t(`finance.method.${p.method}`) },
    ...(p.bankAccountId && bank.nameOf(p.bankAccountId)
      ? [{ label: t('acct.bankAcc.account'), value: bank.nameOf(p.bankAccountId) }]
      : []),
    { label: t('finance.pay.reference'), value: p.reference || '—' },
    ...(invoice ? [{ label: t('finance.inv.code'), value: invoice.code }] : []),
    ...(p.voucherCode ? [{ label: t('finance.pay.voucher'), value: p.voucherCode }] : []),
    ...(p.refundVoucherCode ? [{ label: t('finance.pay.refundVoucher'), value: p.refundVoucherCode }] : []),
    ...(p.fee ? [{ label: t('finance.pay.fee'), value: f.money(p.fee) }] : []),
    ...(p.cheque
      ? [
          { label: t('finance.chq.number'), value: `${p.cheque.number} · ${p.cheque.bank}` },
          { label: t('finance.chq.due'), value: f.date(p.cheque.dueDate) },
          {
            label: t('finance.chq.status'),
            value: [t(`finance.chq.is.${p.cheque.status}`), p.cheque.reason].filter(Boolean).join(' · ')
          }
        ]
      : []),
    ...(isAdvance(p) ? [{ label: t('finance.adv.leftCol'), value: f.money(leftOf(p)) }] : []),
    ...(p.recovery ? [{ label: t('finance.wo.recover'), value: t('finance.wo.recoverHint') }] : []),
    ...(p.refunds ?? []).map((r) => ({
      label: `${t('finance.pay.refundVoucher')} ${r.voucherCode}`,
      value: [f.money(r.amount), f.date(r.decidedAt ?? r.requestedAt), r.beneficiary].filter(Boolean).join(' · ')
    })),
    ...(p.refund?.status === 'pendingApproval' && p.refund.amount
      ? [
          {
            label: t('finance.refund.asked'),
            value: [f.money(p.refund.amount), p.refund.beneficiary].filter(Boolean).join(' · ')
          }
        ]
      : []),
    ...(p.allocations ?? []).map((a) => ({
      label: t('finance.adv.on', { code: invoices.data?.find((i) => i.id === a.invoiceId)?.code ?? '' }),
      value: `${f.money(a.amount)} · ${f.date(a.at)}`
    })),
    ...(bill ? [{ label: t('finance.ap.code'), value: bill.code }] : []),
    { label: t('finDetails.recordedBy'), value: person(p.by) },
    ...(p.verifiedBy ? [{ label: t('finDetails.verifiedBy'), value: person(p.verifiedBy, p.verifiedAt) }] : []),
    ...(p.approvedBy ? [{ label: t('finance.pay.decidedBy'), value: person(p.approvedBy, p.approvedAt) }] : []),
    ...(p.executedBy ? [{ label: t('finDetails.executedBy'), value: person(p.executedBy, p.executedAt) }] : []),
    ...(p.refund
      ? [
          {
            label: t('finance.pay.refundRequestedBy'),
            value: person(p.refund.requestedBy, p.refund.requestedAt)
          },
          ...(p.refund.decidedBy
            ? [
                {
                  label: t(
                    p.refund.status === 'approved' ? 'finance.pay.refundApprovedBy' : 'finance.pay.refundRejectedBy'
                  ),
                  value: person(p.refund.decidedBy, p.refund.decidedAt)
                }
              ]
            : [])
        ]
      : []),
    ...(p.refundReason || p.refund
      ? [{ label: t('finance.pay.refundReason'), value: p.refund?.reason ?? p.refundReason, full: true }]
      : []),
    {
      label: t('finance.pay.proof'),
      value:
        p.channel === 'gateway' && !p.proof ? (
          t('finance.pay.proofGateway')
        ) : p.proof ? (
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => onProof(p)}>
            {p.proof.name}
          </button>
        ) : (
          t('finance.pay.proofMissing')
        ),
      full: true
    }
  ];
  const links: RecordLink[] = [
    ...(invoice ? [{ label: invoice.code, to: `/finance/invoices?open=${encodeURIComponent(invoice.id)}` }] : []),
    ...(bill ? [{ label: bill.code, to: `/finance/payables?open=${encodeURIComponent(bill.id)}` }] : []),
    ...(p.clientId ? [{ label: party, to: `/clients/${encodeURIComponent(p.clientId)}` }] : [])
  ];
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${p.code} · ${party}`}
      subtitle={<StatusBadge status={key} tone={key === 'awaitingExecution' ? 'info' : undefined} />}
      fields={fields}
      links={links}
      actions={children}
    />
  );
}
