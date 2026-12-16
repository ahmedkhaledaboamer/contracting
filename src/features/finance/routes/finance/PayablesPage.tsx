import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { HandCoinsIcon, BanIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { type Bill, type PaymentMethod, billVatTreatments, paymentMethods } from '../../../../types/backoffice';
import { mayCall } from '../../../../lib/accessPolicy';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useBills, usePayments } from '../../../backoffice/api';
import { usePurchaseOrders, useSuppliers, useProjects } from '../../../operations/api';
import { currentTime } from '../../../../lib/dates';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { financeRepository } from '../../repository';
import { useProjectCode, useSupplierById } from '../../../../hooks/useLookups';
import { billSchema, billPaymentSchema } from '../../schemas';
import { reasonSchema } from '../../../sales/schemas';
import { VoidBillDialog } from '../../components/VoidBillDialog';
import { BillMatchTable, BillLinesDialog } from '../../components/BillLines';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { type RecordField, RecordDetails } from '../../../../components/ui/RecordDetails';
import { byId, byCode } from './shared';

export function PayablesPage() {
  const projectCode = useProjectCode();
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<Bill>();
  const { data, isLoading, isError, refetch } = useBills();
  const pay = useCommand(
    financeRepository.requestBillPayment,
    (v: { id: string; amount: number; method: PaymentMethod; reference: string }) => v
  );
  const [paying, setPaying] = useState<Bill | null>(null);
  const [adding, setAdding] = useState(false);
  /** A manual bill being corrected (nothing paid or requested on it yet). */
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  /** A bill Accounts is voiding (nothing paid or requested on it). */
  const [voiding, setVoiding] = useState<Bill | null>(null);
  const canVoid = mayCall(role, 'finance', 'voidBill', false);
  /** An invoice that does not match its order, being accepted by management. */
  const [accepting, setAccepting] = useState<Bill | null>(null);
  /** PRC-05: a purchase-order invoice whose lines Accounts is entering for the line match. */
  const [lining, setLining] = useState<Bill | null>(null);
  const accept = useCommand(financeRepository.acceptBillMatch);
  const orders = usePurchaseOrders();
  const unmatched = (b: Bill) => b.match?.status === 'exception' && !b.match.accepted;
  const createBill = useCommand(financeRepository.createBill);
  const updateBill = useCommand(financeRepository.updateBill);
  const canEditBills = can('finance', 'edit');
  const suppliers = useSuppliers();
  const projects = useProjects();
  const rows = data ?? [];
  const details = useOpenRecord(data, byId, { keys: byCode });
  const payments = usePayments();
  const balance = (b: Bill) => b.amount - b.paid;
  /** NFR-02: what is still due in a foreign bill's own currency (what a payment request is entered in). */
  const dueIn = (b: Bill) => (b.fx ? Math.round((b.fx.amount - b.fx.paid) * 100) / 100 : balance(b));
  const foreign = (currency: string, amount: number) =>
    `${currency} ${f.number(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const sum = (list: Bill[]) =>
    f.money(
      list.reduce((s, b) => s + balance(b), 0),
      { compact: true }
    );

  const billFields = (r: Bill): RecordField[] => [
    { label: t('proc.sup.name'), value: f.l(supplierById(r.supplierId)?.name) },
    { label: t('finance.bill.reference'), value: r.invoiceNo ?? r.poCode },
    ...(r.match
      ? [
          {
            label: t('stk.match.label'),
            value: `${t(`status.${r.match.status}`)}${r.match.reasons.map((x) => ` · ${t(`stk.match.${x}`)}`).join('')}`
          },
          {
            label: t('stk.match.figures'),
            value: [r.match.ordered, r.match.received, r.match.billed].map((n) => f.money(n)).join(' / ')
          },
          ...(r.match.accepted ? [{ label: t('stk.match.accepted'), value: r.match.accepted.note, full: true }] : []),
          // PRC-05: a line outside tolerance keeps the invoice out of the books until management accepts it.
          ...(r.match.lines?.some((l) => l.status === 'exception') && !r.match.accepted
            ? [{ label: t('finance.bill.lines.posting'), value: t('finance.bill.lines.held'), full: true }]
            : [])
        ]
      : []),
    { label: t('projects.col.code'), value: r.projectId ? projectCode(r.projectId) : t('finance.bill.noProject') },
    { label: t('vat.treatment'), value: t(`vat.treatments.${r.vatTreatment ?? 'standard'}`) },
    { label: t('finance.ap.amount'), value: f.money(r.voided?.amount ?? r.amount) },
    ...(r.fx
      ? [
          {
            label: t('finance.fx.original'),
            value: t('finance.fx.atRate', {
              amount: foreign(r.fx.currency, r.fx.amount),
              rate: f.number(r.fx.rate, { maximumFractionDigits: 6 })
            })
          },
          { label: t('finance.fx.paidIn', { currency: r.fx.currency }), value: foreign(r.fx.currency, r.fx.paid) }
        ]
      : []),
    { label: t('finance.inv.paid'), value: f.money(r.paid) },
    { label: t('finance.inv.balance'), value: f.money(balance(r)) },
    { label: t('finance.bill.issueDate'), value: f.date(r.issueDate) },
    { label: t('finance.inv.due'), value: f.date(r.dueDate) },
    ...(r.voided ? [{ label: t('status.void'), value: r.voided.reason, full: true }] : [])
  ];

  const billActions = (r: Bill) => (
    <>
      {balance(r) > 0 && (
        <Button
          size="xs"
          icon={<HandCoinsIcon />}
          disabledReason={
            !canEditBills ? t('common.noPermission') : unmatched(r) ? t('finance.bill.matchException') : undefined
          }
          onClick={() => setPaying(r)}
        >
          {t('finance.ap.pay')}
        </Button>
      )}
      {r.poId && r.invoiceNo && !r.voided && r.paid === 0 && (
        <Button
          size="xs"
          variant="ghost"
          disabledReason={mayCall(role, 'finance', 'setBillLines', false) ? undefined : t('common.noPermission')}
          onClick={() => setLining(r)}
        >
          {t('finance.bill.lines.action')}
        </Button>
      )}
      {unmatched(r) && mayCall(role, 'finance', 'acceptBillMatch', false) && (
        <Button
          size="xs"
          disabledReason={r.enteredBy === user.id ? t('finance.blocked.ownRequest') : undefined}
          onClick={() => setAccepting(r)}
        >
          {t('stk.match.accept')}
        </Button>
      )}
      {!r.voided && r.paid === 0 && (
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('finForms.void.title', { code: r.code })}
          title={t('finForms.void.title', { code: r.code })}
          disabledReason={canVoid ? undefined : t('common.noPermission')}
          onClick={() => setVoiding(r)}
        >
          <BanIcon />
        </Button>
      )}
      {r.voided && (
        <span className="text-xs text-fg-subtle">{t('finForms.void.because', { reason: r.voided.reason })}</span>
      )}
      {!r.poId && !r.voided && r.paid === 0 && (
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('finance.bill.editTitle', { code: r.code })}
          disabledReason={canEditBills ? undefined : t('common.noPermission')}
          onClick={() => setEditingBill(r)}
        >
          <PencilIcon />
        </Button>
      )}
    </>
  );

  const columns = useMemo<ColumnDef<Bill>[]>(
    () => [
      k.code(t('finance.ap.code'), (r) => r.code),
      k.code(t('chain.po'), (r) => r.poCode, 'po'),
      k.label(
        'supplier',
        t('proc.sup.name'),
        (r) => r.supplierId,
        (r) => f.l(supplierById(r.supplierId)?.name)
      ),
      k.code(t('projects.col.code'), (r) => projectCode(r.projectId), 'project'),
      k.money('amount', t('finance.ap.amount'), (r) => r.voided?.amount ?? r.amount),
      k.text('foreign', t('finance.fx.original'), (r) => (r.fx ? foreign(r.fx.currency, r.fx.amount) : '—')),
      k.label(
        'vatTreatment',
        t('vat.treatment'),
        (r) => r.vatTreatment ?? 'standard',
        (r) => t(`vat.treatments.${r.vatTreatment ?? 'standard'}`)
      ),
      k.money('balance', t('finance.inv.balance'), balance),
      k.date('due', t('finance.inv.due'), (r) => r.dueDate),
      k.text('match', t('stk.match.label'), (r) =>
        r.match ? (r.match.accepted ? t('stk.match.accepted') : t(`status.${r.match.status}`)) : '—'
      ),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions(billActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, supplierById, projectCode, canEditBills, canVoid]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.ap.title')}
        description={t('finance.ap.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('finance', 'create') ? undefined : t('common.noPermission')}
          >
            {t('finance.bill.new')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.ap.open'), value: sum(rows.filter((b) => balance(b) > 0)) },
          { label: t('status.overdue'), value: sum(rows.filter((b) => b.status === 'overdue')) },
          { label: t('status.partial'), value: sum(rows.filter((b) => b.status === 'partial')) },
          { label: t('finance.ap.bills'), value: f.number(rows.length) }
        ]}
      />

      <DataTable<Bill>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="bills"
        exportName="payables"
        exportTitle={t('finance.ap.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('finance.ap.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['open', 'partial', 'paid', 'overdue', 'void'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={
          <EmptyState icon={HandCoinsIcon} title={t('finance.ap.emptyTitle')} description={t('finance.ap.emptyBody')} />
        }
      />

      <FormDialog
        key={editingBill?.id ?? (adding ? 'open' : 'closed')}
        schema={billSchema}
        serverError={editingBill ? updateBill.error : createBill.error}
        open={adding || editingBill !== null}
        onClose={() => {
          setAdding(false);
          setEditingBill(null);
        }}
        title={editingBill ? t('finance.bill.editTitle', { code: editingBill.code }) : t('finance.bill.new')}
        description={editingBill ? t('finance.bill.editHint') : t('finance.bill.hint')}
        submitLabel={editingBill ? t('common.save') : t('finance.bill.create')}
        busy={createBill.isPending || updateBill.isPending}
        initial={
          editingBill
            ? {
                supplierId: editingBill.supplierId,
                projectId: editingBill.projectId ?? '',
                reference: editingBill.poCode,
                amount: String(editingBill.fx?.amount ?? editingBill.amount),
                vatTreatment: editingBill.vatTreatment ?? 'standard',
                issueDate: editingBill.issueDate.slice(0, 10),
                dueDays: String(
                  Math.max(
                    0,
                    Math.round(
                      (new Date(editingBill.dueDate).getTime() - new Date(editingBill.issueDate).getTime()) / 86_400_000
                    )
                  )
                )
              }
            : {
                vatTreatment: 'standard',
                dueDays: '30',
                issueDate: new Date(currentTime()).toISOString().slice(0, 10),
                projectId: '',
                supplierId: '',
                poId: ''
              }
        }
        fields={[
          ...(editingBill
            ? []
            : [
                {
                  name: 'poId',
                  label: t('stk.match.po'),
                  type: 'select' as const,
                  full: true,
                  hint: t('stk.match.poHint'),
                  options: (orders.data ?? [])
                    .filter((o) => o.status === 'approved')
                    .map((o) => ({ value: o.id, label: `${o.code} · ${f.l(supplierById(o.supplierId)?.name)}` }))
                }
              ]),
          {
            name: 'supplierId',
            label: t('proc.sup.name'),
            type: 'select',
            required: true,
            showWhen: (v) => !v.poId,
            options: (suppliers.data ?? []).map((x) => ({ value: x.id, label: `${x.code} · ${f.l(x.name)}` }))
          },
          {
            name: 'projectId',
            label: t('finance.bill.project'),
            type: 'select',
            showWhen: (v) => !v.poId,
            options: [
              { value: '', label: t('finance.bill.noProject') },
              ...(projects.data ?? []).map((x) => ({ value: x.id, label: `${x.code} · ${f.l(x.title)}` }))
            ]
          },
          { name: 'reference', label: t('finance.bill.reference'), required: true },
          {
            name: 'amount',
            label: t('finance.bill.amount'),
            type: 'amount',
            required: true,
            hint: t('finance.fx.billHint')
          },
          {
            name: 'vatTreatment',
            label: t('vat.treatment'),
            type: 'select',
            required: true,
            hint: t('finance.bill.vatHint'),
            options: billVatTreatments.map((v) => ({
              value: v,
              label: `${t(`vat.treatments.${v}`)} · ${t(`vat.rates.${v}`)}`
            }))
          },
          { name: 'issueDate', label: t('finance.bill.issueDate'), type: 'date', required: true },
          { name: 'dueDays', label: t('finance.bill.dueDays'), type: 'quantity', required: true }
        ]}
        onSubmit={(v) =>
          editingBill
            ? updateBill.mutate(
                { id: editingBill.id, ...v },
                {
                  onSuccess: (bill) => {
                    toast.success(t('finance.bill.updated', { code: bill.code }));
                    setEditingBill(null);
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            : createBill.mutate(
                { ...v, poId: v.poId || undefined },
                {
                  onSuccess: (bill) => {
                    toast.success(t('finance.bill.created', { code: bill.code }));
                    setAdding(false);
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
        }
      />

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(supplierById(details.record.supplierId)?.name)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={billFields(details.record)}
          links={[
            ...(details.record.poId
              ? [
                  {
                    label: details.record.poCode,
                    to: `/procurement/orders?open=${encodeURIComponent(details.record.poId)}`
                  }
                ]
              : []),
            ...(details.record.projectId
              ? [
                  {
                    label: projectCode(details.record.projectId),
                    to: `/projects/${encodeURIComponent(details.record.projectId)}`
                  }
                ]
              : []),
            ...(payments.data ?? [])
              .filter((x) => x.billId === details.record?.id)
              .map((x) => ({ label: x.code, to: `/finance/payments?open=${encodeURIComponent(x.id)}` }))
          ]}
          actions={billActions(details.record)}
        >
          {details.record.match && <BillMatchTable match={details.record.match} />}
        </RecordDetails>
      )}
      <BillLinesDialog
        bill={lining}
        order={(orders.data ?? []).find((o) => o.id === lining?.poId)}
        onClose={() => setLining(null)}
      />
      <FormDialog
        key={accepting?.id ?? 'none'}
        schema={reasonSchema}
        serverError={accept.error}
        open={accepting !== null}
        onClose={() => setAccepting(null)}
        title={`${t('stk.match.accept')} · ${accepting?.code ?? ''}`}
        description={t('stk.match.acceptHint')}
        submitLabel={t('common.confirm')}
        busy={accept.isPending}
        fields={[{ name: 'reason', label: t('stk.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) =>
          accepting &&
          accept.mutate(
            { id: accepting.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setAccepting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <VoidBillDialog bill={voiding} onClose={() => setVoiding(null)} />
      <FormDialog
        schema={billPaymentSchema(paying ? dueIn(paying) : 0)}
        serverError={pay.error}
        open={paying !== null}
        onClose={() => setPaying(null)}
        title={t('finance.ap.pay')}
        description={t('finance.ap.payHint')}
        submitLabel={t('finance.ap.request')}
        busy={pay.isPending}
        initial={{ amount: paying ? String(dueIn(paying)) : '', method: 'bank' }}
        fields={[
          {
            name: 'amount',
            label: paying?.fx ? t('finance.fx.amountIn', { currency: paying.fx.currency }) : t('finance.pay.amount'),
            type: 'amount',
            required: true,
            hint: paying?.fx ? t('finance.fx.payHint') : undefined
          },
          {
            name: 'method',
            label: t('finance.pay.method'),
            type: 'select',
            required: true,
            options: paymentMethods.map((m) => ({ value: m, label: t(`finance.method.${m}`) }))
          },
          { name: 'reference', label: t('finance.pay.reference'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          paying &&
          pay.mutate(
            { id: paying.id, amount: v.amount, method: v.method as PaymentMethod, reference: v.reference },
            {
              onSuccess: () => {
                toast.success(t('finance.ap.requested'));
                setPaying(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
