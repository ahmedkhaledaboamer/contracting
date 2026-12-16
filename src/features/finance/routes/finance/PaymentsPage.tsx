import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import {
  XIcon,
  PrinterIcon,
  LandmarkIcon,
  CheckIcon,
  BanknoteIcon,
  FileDownIcon,
  HandCoinsIcon,
  PlusIcon
} from 'lucide-react';
import {
  type Payment,
  type Invoice,
  isAdvance,
  isSettled,
  leftOf,
  allocatedOf,
  paymentMethods,
  type PaymentMethod
} from '../../../../types/backoffice';
import type { ExecutePaymentInput } from '../../../backoffice/engine';
import { mayCall } from '../../../../lib/accessPolicy';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { issued, openBalance } from '../../../../utils/finance';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { Badge } from '../../../../components/ui/Badge';
import { usePayments, useInvoices } from '../../../backoffice/api';
import { DuesTable } from '../../components/DuesTable';
import { PaymentDialog } from '../../components/InvoiceDialogs';
import {
  RefundDialog,
  VerifyReceiptDialog,
  AllocateDialog,
  ReverseAllocationDialog,
  BounceDialog
} from '../../components/ReceiptDialogs';
import { usePrintVoucher } from '../../components/usePrintVoucher';
import { useBankAccountField } from '../../../accounting/components/useBankAccountField';
import { currentTime } from '../../../../lib/dates';
import { businessDay } from '../../../../utils/periods';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { financeRepository } from '../../repository';
import { useClientById, useSupplierById, useEmployeeById, useFeature } from '../../../../hooks/useLookups';
import { pickInvoiceSchema, executePaymentSchema, PROOF_ACCEPT } from '../../schemas';
import { ProofButton, PaymentProofDialog } from '../../components/PaymentProofDialog';
import { PaymentFileDialog } from '../../components/PaymentFileDialog';
import { SegmentedControl } from '../../../../components/ui/SegmentedControl';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parsePaymentsSearch, isNamedRecord } from '../../../../lib/drilldownSearch';
import { FilterChips } from '../../../../components/ui/FilterChips';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { byId, byCode, isNamed, paymentStatusKey } from './shared';
import { PaymentDetails } from './PaymentDetails';

type PaymentsView = 'all' | 'cheques' | 'advances' | 'dues';

export function PaymentsPage() {
  const clientById = useClientById();
  const supplierById = useSupplierById();
  const employeeOf = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<Payment>();
  const { data, isLoading, isError, refetch } = usePayments();
  const decide = useCommand(financeRepository.decidePayments, ({ id, approve }: { id: string; approve: boolean }) => ({
    ids: [id],
    approve
  }));
  const verify = useCommand(financeRepository.verifyPayment, (v: { id: string }) => v);
  const moveCheque = useCommand(financeRepository.moveCheque);
  const printVoucher = usePrintVoucher();
  const [view, setView] = useState<PaymentsView>('all');
  /** FIN-06: a customer payment with no invoice yet. */
  const [advancing, setAdvancing] = useState(false);
  const [allocating, setAllocating] = useState<Payment | null>(null);
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [bouncing, setBouncing] = useState<Payment | null>(null);
  const execute = useCommand(financeRepository.executePayment, (v: ExecutePaymentInput) => v);
  const fail = useCommand(financeRepository.failPayment, (id: string) => ({ id }));
  const refund = useCommand(financeRepository.refundPayment, (v: { id: string; reason: string }) => v);
  const decideRefund = useCommand(financeRepository.decideRefund, (v: { id: string; approve: boolean }) => v);
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const invoices = useInvoices();
  /** Issued invoices with something left to pay: a manual receipt is recorded against one of them. */
  const payable = (invoices.data ?? []).filter((i) => (issued(i) || i.status === 'proforma') && openBalance(i) > 0);
  const [picking, setPicking] = useState(false);
  const [receiptFor, setReceiptFor] = useState<Invoice | null>(null);
  const canRecord = can('finance', 'create');
  const startReceipt = () => (canRecord ? setPicking(true) : toast.info(t('common.noPermission')));
  // Quick New › Payment: choose the invoice, then the payment form with its required proof.
  usePendingForm('payment', startReceipt);
  /** A pending receipt with no proof on it: the proof is uploaded before it can be verified. */
  const [verifying, setVerifying] = useState<Payment | null>(null);
  const bank = useBankAccountField();
  const [executing, setExecuting] = useState<Payment | null>(null);
  const [viewing, setViewing] = useState<Payment | null>(null);
  const rows = data ?? [];
  // A notification link shows the one payment it is about; the chip lifts the filter.
  const drill = useDrilldownSearch(parsePaymentsSearch);
  const tableRows = (drill.search.payment ? rows.filter((r) => isNamedRecord(r, drill.search.payment)) : rows).filter(
    (r) => (view === 'cheques' ? r.cheque : view === 'advances' ? isAdvance(r) : true)
  );
  // `?open=<id or code>` (or the older `?payment=` link) opens the payment's details.
  const details = useOpenRecord(data, byId, { keys: byCode });
  useOpenNamed(data, drill.search.payment, isNamed, details.open);
  /** Outgoing payments: the GM / CEO approve, then the Accountant executes with proof. */
  const canDecide = mayCall(role, 'finance', 'decidePayments', false);
  /** Maker-checker: whoever requested a supplier payment never releases it. */
  const decideReason = (r: Payment) =>
    !canDecide ? t('approvals.onlyManagement') : r.by === user.id ? t('finance.blocked.ownRequestHint') : undefined;
  const canExecute = mayCall(role, 'finance', 'executePayment', false);
  /** INT-03: Accounts exports approved supplier payments as a bank payment file (Settings › Features, HR-02). */
  const paymentFileOn = useFeature('bankPaymentFile');
  const canPaymentFile = mayCall(role, 'finance', 'createPaymentFile', false) && paymentFileOn;
  const [fileOpen, setFileOpen] = useState(false);
  /** Receipts are verified by Finance. */
  const canVerify = can('finance', 'approve');
  const verifyingIds = verify.pendingInputs.map((v) => v.id);
  const busy = (id: string) =>
    verifyingIds.includes(id) || fail.pendingInputs.includes(id) || refund.pendingInputs.some((v) => v.id === id);
  /** T-23: a manual receipt is confirmed by someone other than whoever recorded it. */
  const verifyReason = (r: Payment) =>
    !canVerify
      ? t('finance.pay.onlyFinance')
      : r.channel !== 'gateway' && r.by === user.id
        ? t('finance.pay.ownReceiptHint')
        : undefined;
  /** FIN-08: the GM / CEO decide a refund, never whoever asked for it. */
  const refundReason = (r: Payment) =>
    !mayCall(role, 'finance', 'decideRefund', false)
      ? t('approvals.onlyManagement')
      : r.refund?.requestedBy === user.id
        ? t('finance.blocked.ownRequestHint')
        : undefined;
  const afterChange = (key: string) => ({
    onSuccess: () => toast.success(t(key)),
    onError: (error: unknown) => toast.error(errorText(t, error))
  });
  const flow = (d: 'in' | 'out') =>
    f.money(
      rows.filter((p) => p.direction === d && isSettled(p)).reduce((s, p) => s + p.amount, 0),
      { compact: true }
    );

  const failButton = (r: Payment) => (
    <Button
      size="xs"
      variant="ghost"
      icon={<XIcon />}
      loading={fail.pendingInputs.includes(r.id)}
      disabled={busy(r.id)}
      disabledReason={canVerify ? undefined : t('finance.pay.onlyFinance')}
      onClick={() => fail.mutate(r.id, afterChange('finance.pay.failedToast'))}
    >
      {t('finance.pay.markFailed')}
    </Button>
  );
  const voucherButton = (r: Payment) =>
    (r.refundVoucherCode ?? r.voucherCode) && (
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={t(r.refundVoucherCode ? 'finance.pay.refundVoucher' : 'finance.pay.voucher')}
        onClick={() => printVoucher(r)}
      >
        <PrinterIcon />
      </Button>
    );
  const bounceButton = (r: Payment) => (
    <Button
      size="xs"
      variant="ghost"
      icon={<XIcon />}
      disabledReason={canVerify ? undefined : t('finance.pay.onlyFinance')}
      onClick={() => setBouncing(r)}
    >
      {t('finance.chq.bounce')}
    </Button>
  );

  const paymentActions = (r: Payment) =>
    r.direction === 'in' && r.status === 'pending' && r.cheque?.status === 'received' ? (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<LandmarkIcon />}
          loading={moveCheque.pendingInputs.some((v) => v.id === r.id)}
          disabledReason={
            !canVerify
              ? t('finance.pay.onlyFinance')
              : r.cheque.dueDate > businessDay(currentTime())
                ? t('finance.chq.notDue')
                : undefined
          }
          onClick={() => moveCheque.mutate({ id: r.id, action: 'deposit' }, afterChange('finance.chq.depositedToast'))}
        >
          {t('finance.chq.deposit')}
        </Button>
        {failButton(r)}
      </>
    ) : r.direction === 'in' && r.status === 'pending' ? (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          loading={verifyingIds.includes(r.id)}
          disabled={busy(r.id)}
          disabledReason={verifyReason(r)}
          onClick={() =>
            (r.proof || r.channel === 'gateway') && r.method !== 'card' && (!bank.several || r.method === 'cash')
              ? verify.mutate({ id: r.id }, afterChange('finance.pay.verifiedToast'))
              : setVerifying(r)
          }
        >
          {t(r.cheque ? 'finance.chq.clear' : 'finance.pay.verify')}
        </Button>
        {r.cheque ? bounceButton(r) : failButton(r)}
      </>
    ) : r.direction === 'in' && r.status === 'verified' && r.refund?.status === 'pendingApproval' ? (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          loading={decideRefund.pendingInputs.some((v) => v.id === r.id)}
          disabledReason={refundReason(r)}
          onClick={() => decideRefund.mutate({ id: r.id, approve: true }, afterChange('finance.pay.refundedToast'))}
        >
          {t('finance.pay.refundApprove')}
        </Button>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('finance.pay.refundReject')}
          disabledReason={refundReason(r)}
          onClick={() =>
            decideRefund.mutate({ id: r.id, approve: false }, afterChange('finance.pay.refundRejectedToast'))
          }
        >
          <XIcon />
        </Button>
      </>
    ) : r.direction === 'in' && r.status === 'verified' ? (
      <>
        {isAdvance(r) && leftOf(r) > 0.004 && (
          <Button
            size="xs"
            variant="primary"
            disabledReason={canVerify ? undefined : t('finance.pay.onlyFinance')}
            onClick={() => setAllocating(r)}
          >
            {t('finance.adv.allocate')}
          </Button>
        )}
        {r.cheque?.status === 'cleared' && bounceButton(r)}
        {isAdvance(r) && allocatedOf(r) > 0.004 && mayCall(role, 'finance', 'reverseAllocation', false) && (
          <Button size="xs" variant="ghost" onClick={() => setReversing(r)}>
            {t('finance.adv.reverse')}
          </Button>
        )}
        {leftOf(r) > 0.004 && !r.recovery && (
          <Button
            size="xs"
            variant="ghost"
            disabledReason={canVerify ? undefined : t('finance.pay.onlyFinance')}
            onClick={() => setRefunding(r)}
          >
            {t('finance.pay.refund')}
          </Button>
        )}
        {voucherButton(r)}
      </>
    ) : r.direction === 'in' && r.status === 'refunded' && r.refundVoucherCode ? (
      voucherButton(r)
    ) : r.direction === 'out' && r.status === 'approved' ? (
      <Button
        size="xs"
        variant="primary"
        icon={<BanknoteIcon />}
        loading={execute.pendingInputs.some((v) => v.id === r.id)}
        disabledReason={canExecute ? undefined : t('finance.pay.onlyAccountant')}
        onClick={() => setExecuting(r)}
      >
        {t('finance.pay.execute')}
      </Button>
    ) : r.status !== 'pendingApproval' ? null : (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          disabledReason={decideReason(r)}
          onClick={() =>
            decide.mutate(
              { id: r.id, approve: true },
              {
                onSuccess: () => toast.success(t('finance.pay.approvedToast')),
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
          disabledReason={decideReason(r)}
          onClick={() =>
            decide.mutate(
              { id: r.id, approve: false },
              {
                onSuccess: () => toast.success(t('common.updated')),
                onError: (error) => toast.error(errorText(t, error))
              }
            )
          }
        >
          {t('approvals.reject')}
        </Button>
      </>
    );

  const columns = useMemo<ColumnDef<Payment>[]>(
    () => [
      k.code(t('finance.pay.code'), (r) => r.code),
      k.date('date', t('finance.pay.date'), (r) => r.date),
      k.label(
        'direction',
        t('finance.pay.direction'),
        (r) => r.direction,
        (r) => t(`finance.pay.${r.direction}`)
      ),
      k.text(
        'party',
        t('finance.pay.party'),
        (r) =>
          r.clientId ? f.l(clientById(r.clientId)?.name) : r.supplierId ? f.l(supplierById(r.supplierId)?.name) : '—',
        true
      ),
      k.money('amount', t('finance.pay.amount'), (r) => r.amount),
      k.label(
        'method',
        t('finance.pay.method'),
        (r) => r.method,
        (r) => t(`finance.method.${r.method}`)
      ),
      k.text('reference', t('finance.pay.reference'), (r) => r.reference),
      ...(view === 'cheques'
        ? [
            k.text('chequeNo', t('finance.chq.number'), (r) =>
              r.cheque ? `${r.cheque.number} · ${r.cheque.bank}` : '—'
            ),
            k.date('chequeDue', t('finance.chq.due'), (r) => r.cheque?.dueDate ?? ''),
            k.label(
              'chequeStatus',
              t('finance.chq.status'),
              (r) => r.cheque?.status ?? '',
              (r) => (r.cheque ? t(`finance.chq.is.${r.cheque.status}`) : '—')
            )
          ]
        : []),
      ...(view === 'advances'
        ? [k.money('advanceLeft', t('finance.adv.leftCol'), (r) => (r.status === 'verified' ? leftOf(r) : 0))]
        : []),
      // The GM / CEO decision on an outgoing payment: who and when, approved or rejected.
      k.text('decision', t('finance.pay.decidedBy'), (r) =>
        r.direction === 'out' && r.approvedBy
          ? `${f.l(employeeOf(r.approvedBy)?.name) || r.approvedBy}${r.approvedAt ? ` · ${f.date(r.approvedAt)}` : ''}`
          : '—'
      ),
      {
        ...k.status('status', t('finance.inv.status'), (r) => r.status),
        meta: { label: t('finance.inv.status'), exportValue: (r: Payment) => t(`status.${paymentStatusKey(r)}`) },
        cell: ({ row }) => {
          const key = paymentStatusKey(row.original);
          return (
            <span className="inline-flex flex-wrap items-center gap-1">
              <StatusBadge status={key} tone={key === 'awaitingExecution' ? 'info' : undefined} />
              {row.original.paymentFileId && key === 'awaitingExecution' && (
                <Badge tone="violet">{t('finance.pf.inFile')}</Badge>
              )}
              {row.original.refund?.status === 'pendingApproval' && (
                <Badge tone="warning">{t('finance.pay.refundBadge')}</Badge>
              )}
              {isAdvance(row.original) && <Badge tone="info">{t('finance.adv.badge')}</Badge>}
              {row.original.cheque && (
                <Badge tone={row.original.cheque.status === 'bounced' ? 'danger' : 'neutral'}>
                  {t(`finance.chq.is.${row.original.cheque.status}`)}
                </Badge>
              )}
            </span>
          );
        }
      },
      {
        id: 'proof',
        header: t('finance.pay.proof'),
        accessorFn: (r) => r.proof?.name ?? '',
        enableSorting: false,
        meta: { label: t('finance.pay.proof') },
        cell: ({ row }) => <ProofButton payment={row.original} onOpen={setViewing} />
      },
      k.actions(paymentActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      k,
      f,
      t,
      canDecide,
      canExecute,
      canVerify,
      clientById,
      supplierById,
      verify.pendingInputs,
      execute.pendingInputs,
      fail.pendingInputs,
      refund.pendingInputs,
      decideRefund.pendingInputs,
      moveCheque.pendingInputs,
      printVoucher,
      view,
      user.id
    ]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.pay.title')}
        description={t('finance.pay.subtitle')}
        actions={
          <>
            {canPaymentFile && (
              <Button variant="secondary" size="sm" icon={<FileDownIcon />} onClick={() => setFileOpen(true)}>
                {t('finance.pf.open')}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<HandCoinsIcon />}
              onClick={() => setAdvancing(true)}
              disabledReason={canRecord ? undefined : t('common.noPermission')}
            >
              {t('finance.adv.record')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={startReceipt}
              disabledReason={canRecord ? undefined : t('common.noPermission')}
            >
              {t('finance.pay.record')}
            </Button>
          </>
        }
      />
      <PaymentFileDialog open={fileOpen} payments={rows} onClose={() => setFileOpen(false)} />
      <FilterChips
        chips={drill.search.payment ? [{ key: 'payment', label: t('drill.record'), value: drill.search.payment }] : []}
        onRemove={() => drill.remove('payment')}
        onClear={drill.clear}
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.pay.in'), value: flow('in') },
          { label: t('finance.pay.out'), value: flow('out') },
          {
            label: t('finance.pay.toVerifyCount'),
            value: f.number(rows.filter((p) => p.status === 'pending').length),
            sub: t('finance.pay.awaitingApproval', {
              n: f.number(rows.filter((p) => p.status === 'pendingApproval').length)
            })
          },
          {
            label: t('status.awaitingExecution'),
            value: f.number(rows.filter((p) => p.direction === 'out' && p.status === 'approved').length),
            sub: t('finance.pay.executeHint')
          },
          { label: t('common.total'), value: f.number(rows.length) }
        ]}
      />

      <SegmentedControl<PaymentsView>
        ariaLabel={t('finance.pay.view')}
        value={view}
        onChange={setView}
        options={(['all', 'cheques', 'advances', 'dues'] as const).map((v) => ({
          value: v,
          label: t(`finance.pay.viewOf.${v}`)
        }))}
      />
      {view === 'dues' ? (
        <DuesTable payments={rows} />
      ) : (
        <DataTable<Payment>
          data={tableRows}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          pinned={['code']}
          exportName="payments"
          importEntity="receipts"
          exportTitle={t('finance.pay.title')}
          canExport={can('finance', 'export')}
          searchPlaceholder={t('finance.pay.search')}
          initialSorting={[{ id: 'date', desc: true }]}
          onRowClick={details.open}
          filters={[
            {
              columnId: 'direction',
              label: t('finance.pay.direction'),
              options: ['in', 'out'].map((v) => ({ value: v, label: t(`finance.pay.${v}`) }))
            },
            {
              columnId: 'method',
              label: t('finance.pay.method'),
              options: paymentMethods.map((v) => ({ value: v, label: t(`finance.method.${v}`) }))
            }
          ]}
          emptyState={<EmptyState icon={BanknoteIcon} title={t('finance.pay.emptyTitle')} />}
        />
      )}
      <RefundDialog payment={refunding} onClose={() => setRefunding(null)} />
      <FormDialog
        open={picking}
        onClose={() => setPicking(false)}
        title={t('finance.pay.record')}
        description={payable.length ? t('finance.pay.pickHint') : t('finance.pay.noOpenInvoices')}
        submitLabel={t('finance.pay.continue')}
        schema={pickInvoiceSchema}
        fields={[
          {
            name: 'invoiceId',
            label: t('finance.inv.code'),
            type: 'select',
            required: true,
            full: true,
            options: payable.map((i) => ({
              value: i.id,
              label: `${i.code} · ${f.l(clientById(i.clientId)?.name)} · ${f.money(openBalance(i))}`
            }))
          }
        ]}
        onSubmit={({ invoiceId }) => {
          setPicking(false);
          setReceiptFor(payable.find((i) => i.id === invoiceId) ?? null);
        }}
      />
      <PaymentDialog
        invoice={receiptFor}
        advance={advancing}
        onClose={() => {
          setReceiptFor(null);
          setAdvancing(false);
        }}
      />
      <VerifyReceiptDialog payment={verifying} onClose={() => setVerifying(null)} />
      <AllocateDialog payment={allocating} onClose={() => setAllocating(null)} />
      <ReverseAllocationDialog payment={reversing} onClose={() => setReversing(null)} />
      <BounceDialog payment={bouncing} onClose={() => setBouncing(null)} />
      <FormDialog
        open={executing !== null}
        onClose={() => setExecuting(null)}
        title={executing ? t('finance.pay.executeTitle', { code: executing.code }) : ''}
        description={executing ? `${f.money(executing.amount)} · ${t('finance.pay.executeHint')}` : undefined}
        submitLabel={t('finance.pay.execute')}
        busy={execute.isPending}
        schema={executePaymentSchema}
        serverError={execute.error}
        initial={{
          method: executing?.method ?? 'bank',
          reference: executing?.reference ?? '',
          bankAccountId: bank.mainId,
          date: new Date(currentTime()).toISOString().slice(0, 10)
        }}
        fields={[
          {
            name: 'method',
            label: t('finance.pay.method'),
            type: 'select',
            required: true,
            options: paymentMethods.map((m) => ({ value: m, label: t(`finance.method.${m}`) }))
          },
          ...bank.fields.map((fd) => ({ ...fd, showWhen: (v: Record<string, unknown>) => v.method !== 'cash' })),
          { name: 'date', label: t('finance.pay.executeDate'), type: 'date', required: true },
          { name: 'reference', label: t('finance.pay.reference'), required: true, full: true },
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
        onSubmit={(v) =>
          executing &&
          execute.mutate(
            {
              id: executing.id,
              method: v.method as PaymentMethod,
              reference: v.reference,
              date: v.date,
              proof: v.proof,
              ...(v.bankAccountId ? { bankAccountId: v.bankAccountId } : {})
            },
            {
              onSuccess: (payment) => {
                toast.success(t('finance.pay.executedToast', { code: payment.code }));
                setExecuting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      {details.record && (
        <PaymentDetails payment={details.record} onClose={details.close} onProof={setViewing}>
          {paymentActions(details.record)}
        </PaymentDetails>
      )}
      <PaymentProofDialog payment={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
