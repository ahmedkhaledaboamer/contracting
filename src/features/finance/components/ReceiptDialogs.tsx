import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { leftOf, paymentMethods, type Payment, type PaymentMethod } from '../../../types/backoffice';
import { FormDialog } from '../../../components/ui/FormDialog';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { issued, openBalance } from '../../../utils/finance';
import { useInvoices, usePayments } from '../../backoffice/api';
import { useBankAccountField } from '../../accounting/components/useBankAccountField';
import { financeRepository } from '../repository';
import {
  allocateSchema,
  chequeReasonSchema,
  PROOF_ACCEPT,
  refundSchema,
  reverseAllocationSchema,
  verifyReceiptSchema
} from '../schemas';

/** FIN-06: puts part of a customer's advance on one of their issued invoices. */
export function AllocateDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const invoices = useInvoices();
  const payments = usePayments();
  const allocate = useCommand(financeRepository.allocatePayment);
  const left = payment ? leftOf(payment) : 0;
  const waiting = (id: string) =>
    (payments.data ?? [])
      .filter((p) => p.invoiceId === id && p.direction === 'in' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
  const open = (invoices.data ?? []).filter(
    (i) =>
      i.clientId === payment?.clientId &&
      (!payment?.projectId || i.projectId === payment.projectId) &&
      issued(i) &&
      openBalance(i) - waiting(i.id) > 0.004
  );
  return (
    <FormDialog
      key={payment?.id ?? 'allocate'}
      open={payment !== null}
      onClose={onClose}
      title={t('finance.adv.allocate')}
      description={open.length ? t('finance.adv.left', { v: f.money(left) }) : t('finance.adv.noInvoices')}
      submitLabel={t('finance.adv.allocate')}
      busy={allocate.isPending}
      schema={allocateSchema(left)}
      serverError={allocate.error}
      fields={[
        {
          name: 'invoiceId',
          label: t('finance.inv.code'),
          type: 'select',
          required: true,
          full: true,
          options: open.map((i) => ({ value: i.id, label: `${i.code} · ${f.money(openBalance(i) - waiting(i.id))}` }))
        },
        { name: 'amount', label: t('finance.pay.amount'), type: 'amount', required: true }
      ]}
      onSubmit={(v) =>
        payment &&
        allocate.mutate(
          { id: payment.id, ...v },
          {
            onSuccess: () => {
              toast.success(t('finance.adv.allocatedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** FIN-06: takes part of an advance back off an invoice it was put on. */
export function ReverseAllocationDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const invoices = useInvoices();
  const reverse = useCommand(financeRepository.reverseAllocation);
  const on = new Map<string, number>();
  (payment?.allocations ?? []).forEach((a) => on.set(a.invoiceId, (on.get(a.invoiceId) ?? 0) + a.amount));
  const options = [...on].filter(([, v]) => v > 0.004);
  return (
    <FormDialog
      key={payment?.id ?? 'reverse'}
      open={payment !== null}
      onClose={onClose}
      title={t('finance.adv.reverse')}
      description={t('finance.adv.reverseHint')}
      submitLabel={t('finance.adv.reverse')}
      submitTone="danger"
      busy={reverse.isPending}
      schema={reverseAllocationSchema}
      serverError={reverse.error}
      fields={[
        {
          name: 'invoiceId',
          label: t('finance.inv.code'),
          type: 'select',
          required: true,
          full: true,
          options: options.map(([id, v]) => ({
            value: id,
            label: `${invoices.data?.find((i) => i.id === id)?.code ?? id} · ${f.money(v)}`
          }))
        },
        { name: 'amount', label: t('finance.pay.amount'), type: 'amount', required: true },
        { name: 'reason', label: t('finance.chq.reason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={(v) =>
        payment &&
        reverse.mutate(
          { id: payment.id, ...v },
          {
            onSuccess: () => {
              toast.success(t('finance.adv.reversedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** FIN-08: asks to return a receipt, or part of it, to the customer; the GM decides it. */
export function RefundDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const refund = useCommand(financeRepository.refundPayment);
  const left = payment ? leftOf(payment) : 0;
  return (
    <FormDialog
      key={payment?.id ?? 'refund'}
      open={payment !== null}
      onClose={onClose}
      title={t('finance.pay.refundTitle')}
      description={payment ? t('finance.pay.refundBody', { code: payment.code, amount: f.money(left) }) : ''}
      submitLabel={t('finance.pay.refundRequest')}
      submitTone="danger"
      busy={refund.isPending}
      schema={refundSchema(left, payment?.method ?? '')}
      serverError={refund.error}
      initial={{ amount: String(left), method: payment?.method ?? '' }}
      fields={[
        { name: 'amount', label: t('finance.pay.amount'), type: 'amount', required: true },
        {
          name: 'method',
          label: t('finance.pay.method'),
          type: 'select',
          required: true,
          options: paymentMethods.map((m) => ({ value: m, label: t(`finance.method.${m}`) }))
        },
        {
          name: 'beneficiary',
          label: t('finance.refund.to'),
          full: true,
          hint: t('finance.refund.toHint'),
          showWhen: (v) => v.method !== payment?.method
        },
        {
          name: 'evidence',
          label: t('finance.refund.evidence'),
          type: 'file',
          accept: PROOF_ACCEPT,
          full: true
        },
        { name: 'reason', label: t('finance.pay.refundReason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={({ method, beneficiary, evidence, ...v }) =>
        payment &&
        refund.mutate(
          {
            id: payment.id,
            ...v,
            method: method as PaymentMethod,
            ...(method !== payment.method ? { beneficiary } : {}),
            ...(evidence ? { evidence } : {})
          },
          {
            onSuccess: () => {
              toast.success(t('finance.pay.refundRequestedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** FIN-07: the bank returned a cheque. */
export function BounceDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const move = useCommand(financeRepository.moveCheque);
  return (
    <FormDialog
      key={payment?.id ?? 'bounce'}
      open={payment !== null}
      onClose={onClose}
      title={t('finance.chq.bounceTitle', { number: payment?.cheque?.number ?? '' })}
      description={t(payment?.status === 'verified' ? 'finance.chq.bounceCleared' : 'finance.chq.bounceHint')}
      submitLabel={t('finance.chq.bounce')}
      submitTone="danger"
      busy={move.isPending}
      schema={chequeReasonSchema}
      serverError={move.error}
      fields={[{ name: 'reason', label: t('finance.chq.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={({ reason }) =>
        payment &&
        move.mutate(
          { id: payment.id, action: 'bounce', reason },
          {
            onSuccess: () => {
              toast.success(t('finance.chq.bouncedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** Verifying a receipt that still needs its proof, or the bank account it arrived in (ACC-04), or a card receipt and what the card company kept (FIN-12). */
export function VerifyReceiptDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const verify = useCommand(financeRepository.verifyPayment);
  const needsProof = Boolean(payment && !payment.proof && payment.channel !== 'gateway');
  const card = payment?.method === 'card';
  const bank = useBankAccountField();
  return (
    <FormDialog
      key={payment?.id ?? 'verify'}
      open={payment !== null}
      onClose={onClose}
      title={t('finance.pay.verifyTitle', { code: payment?.code ?? '' })}
      description={needsProof ? t('finance.pay.verifyHint') : f.money(payment?.amount ?? 0)}
      submitLabel={t('finance.pay.verify')}
      busy={verify.isPending}
      schema={verifyReceiptSchema(needsProof, payment?.amount ?? 0)}
      serverError={verify.error}
      initial={{ bankAccountId: bank.mainId }}
      fields={[
        ...(payment?.method === 'cash' ? [] : bank.fields),
        ...(card
          ? [{ name: 'fee', label: t('finance.pay.fee'), type: 'amount' as const, hint: t('finance.pay.feeHint') }]
          : []),
        ...(needsProof
          ? [
              {
                name: 'proof',
                label: t('finance.pay.proof'),
                type: 'file' as const,
                accept: PROOF_ACCEPT,
                required: true,
                full: true,
                hint: t('finance.pay.proofHint')
              }
            ]
          : [])
      ]}
      onSubmit={({ proof, fee, bankAccountId }) =>
        payment &&
        verify.mutate(
          {
            id: payment.id,
            ...(proof ? { proof } : {}),
            ...(fee > 0 ? { fee } : {}),
            ...(bankAccountId ? { bankAccountId } : {})
          },
          {
            onSuccess: () => {
              toast.success(t('finance.pay.verifiedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
