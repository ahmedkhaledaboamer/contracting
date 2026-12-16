import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import {
  CheckIcon,
  PencilIcon,
  XIcon,
  ReceiptTextIcon,
  BanknoteIcon,
  PercentIcon,
  EraserIcon,
  ScaleIcon,
  MessageCircleIcon,
  BanIcon,
  FileCodeIcon,
  PlusIcon,
  ReceiptIcon
} from 'lucide-react';
import { type Invoice, vatTreatments } from '../../../../types/backoffice';
import { mayCall } from '../../../../lib/accessPolicy';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useDataScope } from '../../../../hooks/useDataScope';
import { useFormat } from '../../../../lib/format';
import { issued, openBalance, retentionHeld, isDisputed, creditRoom } from '../../../../utils/finance';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { Badge } from '../../../../components/ui/Badge';
import { useCreditByClient, useInvoices } from '../../../backoffice/api';
import { InvoiceCreditGate } from '../../components/CreditControl';
import { invoiceCreditOf } from '../../invoiceCredit';
import { Dialog } from '../../../../components/ui/Dialog';
import { InvoiceDocument, PaymentDialog } from '../../components/InvoiceDialogs';
import { NewInvoiceDialog } from '../../components/NewInvoiceDialog';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { financeRepository } from '../../repository';
import { useClientById, useProjectCode } from '../../../../hooks/useLookups';
import { invoiceEditSchema, creditNoteSchema } from '../../schemas';
import type { PublicLinkSummary } from '../../../../types/portal';
import { SentLinkDialog } from '../../../sales/components/SentLinkDialog';
import { VoidInvoiceDialog } from '../../components/VoidInvoiceDialog';
import { EInvoiceDialog } from '../../components/EInvoiceDialog';
import { type CollectionAction, InvoiceCollectionDialogs } from '../../components/InvoiceCollectionDialogs';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseInvoicesSearch, matchesInvoiceSearch } from '../../../../lib/drilldownSearch';
import { FilterChips } from '../../../../components/ui/FilterChips';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { useScopeLookups } from '../../../../hooks/useScopeDrilldown';
import { byId, byCode, useInvoiceChips, isNamed } from './shared';

export function InvoicesPage() {
  const projectCode = useProjectCode();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user, role } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Invoice>();
  const { data, isLoading, isError, refetch } = useInvoices();
  const issueTax = useCommand(financeRepository.issueTaxInvoice);
  const canIssueTax = mayCall(role, 'finance', 'issueTaxInvoice', false);
  const decide = useCommand(financeRepository.decideInvoices, ({ id, approve }: { id: string; approve: boolean }) => ({
    ids: [id],
    approve
  }));
  const update = useCommand(financeRepository.updateInvoice);
  const credit = useCommand(financeRepository.issueCreditNote);
  // The invoice whose document is open: `?open=<id or code>`, or the one an older `?invoice=` link names.
  const viewing = useOpenRecord(data, byId, { keys: byCode });
  const [paying, setPaying] = useState<Invoice | null>(null);
  // ACC-07: the proforma whose tax invoice credit control stops, with its reasons and the GM's override.
  const [creditFor, setCreditFor] = useState<Invoice | null>(null);
  const creditByClient = useCreditByClient();
  const clientById = useClientById();
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [rejecting, setRejecting] = useState<Invoice | null>(null);
  const [crediting, setCrediting] = useState<Invoice | null>(null);
  /** An issued invoice Accounts is voiding (nothing received on it). */
  const [voidingInvoice, setVoidingInvoice] = useState<Invoice | null>(null);
  const canVoidInvoice = mayCall(role, 'finance', 'voidInvoice', false);
  /** UAE-03 / INT-05: the structured e-invoice of an issued invoice. */
  const [eInvoicing, setEInvoicing] = useState<Invoice | null>(null);
  const canEInvoice = mayCall(role, 'finance', 'eInvoice', true);
  const canRetention = mayCall(role, 'finance', 'setRetention', false);
  /** FIN-10: a link to the invoice, shared by hand on WhatsApp. */
  const canShare = mayCall(role, 'finance', 'shareInvoice', false);
  const share = useCommand(financeRepository.shareInvoice);
  const revokeShare = useCommand(financeRepository.revokeInvoiceShare);
  const [shared, setShared] = useState<{ link: PublicLinkSummary; id: string } | null>(null);
  const canDispute = mayCall(role, 'finance', 'raiseDispute', false);
  const canWriteOff = mayCall(role, 'finance', 'requestWriteOff', false);
  const decideWo = useCommand(financeRepository.decideWriteOff);
  /** Maker-checker: the person who asked for a write-off never decides it. */
  const woReason = (r: Invoice) =>
    !canApprove ? noAccess : r.writeOff?.requestedBy === user.id ? t('finance.blocked.ownRequestHint') : undefined;
  const [collecting, setCollecting] = useState<CollectionAction | null>(null);
  const [adding, setAdding] = useState(false);
  const startAdding = () => setAdding(true);
  // Quick New › Invoice opens the form at once (roles without the right are told why).
  usePendingForm('invoice', () => (can('finance', 'create') ? startAdding() : toast.info(t('common.noPermission'))));
  const failed = (error: unknown) => toast.error(errorText(t, error));
  const drill = useDrilldownSearch(parseInvoicesSearch);
  const chips = useInvoiceChips(drill.search);
  const lookups = useScopeLookups();
  useOpenNamed(data, drill.search.invoice, isNamed, viewing.open);
  const rows = useMemo(
    () => (data ?? []).filter((i) => inScope(i) && matchesInvoiceSearch(i, drill.search, lookups)),
    [data, inScope, drill.search, lookups]
  );
  const canEdit = can('finance', 'edit');
  const canApprove = can('finance', 'approve');
  const noAccess = t('common.noPermission');
  /** Maker-checker: whoever raised or corrected a draft invoice never decides it. */
  const decideReason = (r: Invoice) =>
    !canApprove
      ? noAccess
      : r.createdBy === user.id || r.editedBy?.includes(user.id)
        ? t('finance.blocked.ownRequestHint')
        : undefined;
  const sum = (list: Invoice[], fn: (i: Invoice) => number) => list.reduce((s, i) => s + fn(i), 0);
  const money = (v: number) => f.money(v, { compact: true });
  const open = rows.filter((i) => issued(i) && openBalance(i) > 0);

  const columns = useMemo<ColumnDef<Invoice>[]>(
    () => [
      k.code(t('finance.inv.code'), (r) => r.code),
      k.client(t('finance.inv.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.code(t('projects.col.code'), (r) => projectCode(r.projectId), 'project'),
      k.label(
        'kind',
        t('finance.inv.kind'),
        (r) => r.kind,
        (r) => t(`finance.kind.${r.kind}`)
      ),
      k.money('net', t('finance.inv.net'), (r) => r.net),
      k.label(
        'vatTreatment',
        t('vat.treatment'),
        (r) => r.vatTreatment ?? 'standard',
        (r) => t(`vat.treatments.${r.vatTreatment ?? 'standard'}`)
      ),
      k.percent('vat', t('finance.inv.vat'), (r) => r.vatRate),
      k.money('total', t('finance.inv.total'), (r) => r.total),
      k.money('balance', t('finance.inv.balance'), (r) => openBalance(r)),
      {
        ...k.status('status', t('finance.inv.status'), (r) => r.status),
        cell: ({ row }) => (
          <span className="inline-flex flex-wrap items-center gap-1">
            <StatusBadge status={row.original.status} />
            {retentionHeld(row.original) > 0 && <Badge tone="info">{t('finance.ret.badge')}</Badge>}
            {row.original.partial && issued(row.original) && <Badge>{t('finance.inv.partialBadge')}</Badge>}
            {isDisputed(row.original) && <Badge tone="danger">{t('finance.dispute.badge')}</Badge>}
            {row.original.writeOff?.status === 'pendingApproval' && (
              <Badge tone="warning">{t('finance.wo.badge')}</Badge>
            )}
          </span>
        )
      },
      k.date('due', t('finance.inv.due'), (r) => r.dueDate),
      k.actions((r) =>
        r.status === 'pendingApproval' ? (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={decideReason(r)}
              onClick={() =>
                decide.mutate(
                  { id: r.id, approve: true },
                  { onSuccess: () => toast.success(t('finance.inv.approved', { code: r.code })), onError: failed }
                )
              }
            >
              {t('approvals.approve')}
            </Button>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label={t('finance.inv.editTitle', { code: r.code })}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setEditing(r)}
            >
              <PencilIcon />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={decideReason(r)}
              onClick={() => setRejecting(r)}
            >
              {t('approvals.reject')}
            </Button>
          </>
        ) : r.status === 'proforma' ? (
          <>
            {invoiceCreditOf(creditByClient.get(r.clientId), r.total).reasons.length > 0 && (
              <Button size="xs" variant="danger" onClick={() => setCreditFor(r)}>
                {t('finance.credit.held')}
              </Button>
            )}
            <Button
              size="xs"
              variant="primary"
              icon={<ReceiptTextIcon />}
              loading={issueTax.pendingInputs.some((v) => v.id === r.id)}
              disabledReason={
                !canIssueTax
                  ? noAccess
                  : invoiceCreditOf(creditByClient.get(r.clientId), r.total).blocked
                    ? t('finance.credit.invoiceBlocked')
                    : undefined
              }
              onClick={() =>
                issueTax.mutate(
                  { id: r.id },
                  {
                    onSuccess: (inv) =>
                      toast.success(t('finance.inv.created', { code: inv.code }), {
                        description: t('finance.inv.createdBody')
                      }),
                    onError: failed
                  }
                )
              }
            >
              {t('finance.inv.issueTax')}
            </Button>
            {openBalance(r) > 0 && (
              <Button
                size="xs"
                icon={<BanknoteIcon />}
                disabledReason={canEdit ? undefined : noAccess}
                onClick={() => setPaying(r)}
              >
                {t('finance.pay.record')}
              </Button>
            )}
          </>
        ) : issued(r) && openBalance(r) > 0 ? (
          <>
            <Button
              size="xs"
              icon={<BanknoteIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setPaying(r)}
            >
              {t('finance.pay.record')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<ReceiptTextIcon />}
              disabledReason={canApprove ? undefined : noAccess}
              onClick={() => setCrediting(r)}
            >
              {t('finance.cn.action')}
            </Button>
            {canRetention && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.ret.title', { code: r.code })}
                onClick={() => setCollecting({ invoice: r, kind: 'retention' })}
              >
                <PercentIcon />
              </Button>
            )}
            {r.writeOff?.status === 'pendingApproval' ? (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  icon={<CheckIcon />}
                  disabledReason={woReason(r)}
                  onClick={() =>
                    decideWo.mutate(
                      { id: r.id, approve: true },
                      {
                        onSuccess: () => toast.success(t('finance.wo.approved', { code: r.code })),
                        onError: failed
                      }
                    )
                  }
                >
                  {t('finance.wo.approve')}
                </Button>
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('finance.wo.reject')}
                  disabledReason={woReason(r)}
                  onClick={() =>
                    decideWo.mutate(
                      { id: r.id, approve: false },
                      {
                        onSuccess: () => toast.success(t('finance.wo.rejected', { code: r.code })),
                        onError: failed
                      }
                    )
                  }
                >
                  <XIcon />
                </Button>
              </>
            ) : (
              canWriteOff && (
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('finance.wo.title', { code: r.code })}
                  onClick={() => setCollecting({ invoice: r, kind: 'writeOff' })}
                >
                  <EraserIcon />
                </Button>
              )
            )}
            {canDispute && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.dispute.title', { code: r.code })}
                onClick={() => setCollecting({ invoice: r, kind: 'dispute' })}
              >
                <ScaleIcon />
              </Button>
            )}
            {canShare && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.inv.share', { code: r.code })}
                onClick={() =>
                  share.mutate({ id: r.id }, { onSuccess: (link) => setShared({ link, id: r.id }), onError: failed })
                }
              >
                <MessageCircleIcon />
              </Button>
            )}
            {r.paid === 0 && canVoidInvoice && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.void.title', { code: r.code })}
                onClick={() => setVoidingInvoice(r)}
              >
                <BanIcon />
              </Button>
            )}
            {canEInvoice && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.einv.title', { code: r.code })}
                onClick={() => setEInvoicing(r)}
              >
                <FileCodeIcon />
              </Button>
            )}
          </>
        ) : issued(r) && r.status === 'writtenOff' ? (
          <Button
            size="xs"
            variant="ghost"
            icon={<BanknoteIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => setPaying(r)}
          >
            {t('finance.wo.recover')}
          </Button>
        ) : issued(r) && (r.status === 'paid' || canEInvoice) ? (
          <>
            {r.status === 'paid' && (
              <Button
                size="xs"
                variant="ghost"
                icon={<ReceiptTextIcon />}
                disabledReason={canApprove ? undefined : noAccess}
                onClick={() => setCrediting(r)}
              >
                {t('finance.cn.action')}
              </Button>
            )}
            {canEInvoice && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('finance.einv.title', { code: r.code })}
                onClick={() => setEInvoicing(r)}
              >
                <FileCodeIcon />
              </Button>
            )}
          </>
        ) : null
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      k,
      t,
      canEdit,
      canApprove,
      canVoidInvoice,
      canEInvoice,
      canShare,
      canRetention,
      canDispute,
      canWriteOff,
      canIssueTax,
      issueTax.pendingInputs,
      creditByClient,
      user.id,
      projectCode
    ]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.inv.title')}
        description={t('finance.inv.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={startAdding}
            disabledReason={can('finance', 'create') ? undefined : noAccess}
          >
            {t('finance.inv.new')}
          </Button>
        }
      />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.inv.billed'), value: money(sum(rows.filter(issued), (i) => i.total)) },
          { label: t('finance.inv.collected'), value: money(sum(rows, (i) => i.paid)) },
          {
            label: t('finance.inv.open'),
            value: money(sum(open, openBalance)),
            sub: t('finance.inv.count', { n: f.number(open.length) })
          },
          {
            label: t('status.overdue'),
            value: money(
              sum(
                rows.filter((i) => i.status === 'overdue'),
                openBalance
              )
            ),
            sub: t('finance.inv.count', { n: f.number(rows.filter((i) => i.status === 'overdue').length) })
          }
        ]}
      />

      <DataTable<Invoice>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="invoices"
        exportName="invoices"
        exportTitle={t('finance.inv.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('finance.inv.search')}
        onRowClick={viewing.open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: [
              'proforma',
              'pendingApproval',
              'sent',
              'partial',
              'paid',
              'overdue',
              'writtenOff',
              'rejected',
              'void'
            ].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          },
          {
            columnId: 'kind',
            label: t('finance.inv.kind'),
            options: ['advance', 'progress', 'final', 'amc', 'service'].map((v) => ({
              value: v,
              label: t(`finance.kind.${v}`)
            }))
          }
        ]}
        initialFilters={
          new URLSearchParams(window.location.search).get('status')
            ? [{ id: 'status', value: new URLSearchParams(window.location.search).get('status') }]
            : []
        }
        emptyState={
          <EmptyState icon={ReceiptIcon} title={t('finance.inv.emptyTitle')} description={t('finance.inv.emptyBody')} />
        }
      />

      <InvoiceDocument invoice={viewing.record} onClose={viewing.close} />
      <PaymentDialog invoice={paying} onClose={() => setPaying(null)} />
      <Dialog
        open={creditFor !== null}
        onClose={() => setCreditFor(null)}
        title={t('finance.credit.invoiceBlocked')}
        description={creditFor?.code}
      >
        {creditFor && (
          <InvoiceCreditGate
            clientName={f.l(clientById(creditFor.clientId)?.name)}
            total={creditFor.total}
            credit={invoiceCreditOf(creditByClient.get(creditFor.clientId), creditFor.total)}
          />
        )}
      </Dialog>
      <SentLinkDialog
        link={shared?.link ?? null}
        onClose={() => setShared(null)}
        onRevoke={() =>
          shared &&
          revokeShare.mutate(
            { id: shared.id },
            {
              onSuccess: () => {
                setShared(null);
                toast.success(t('links.revokedToast'));
              },
              onError: failed
            }
          )
        }
      />
      <VoidInvoiceDialog invoice={voidingInvoice} onClose={() => setVoidingInvoice(null)} />
      <EInvoiceDialog invoice={eInvoicing} onClose={() => setEInvoicing(null)} />
      <InvoiceCollectionDialogs action={collecting} onClose={() => setCollecting(null)} />
      <FormDialog
        key={editing?.id ?? 'edit'}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? t('finance.inv.editTitle', { code: editing.code }) : ''}
        description={t('finance.inv.editHint')}
        submitLabel={t('common.save')}
        busy={update.isPending}
        schema={invoiceEditSchema(editing?.issueDate.slice(0, 10) ?? '')}
        serverError={update.error}
        initial={{
          dueDate: editing?.dueDate.slice(0, 10) ?? '',
          vatTreatment: editing?.vatTreatment ?? 'standard'
        }}
        fields={[
          { name: 'dueDate', label: t('finance.inv.due'), type: 'date', required: true },
          {
            name: 'vatTreatment',
            label: t('vat.treatment'),
            type: 'select',
            required: true,
            options: vatTreatments.map((v) => ({
              value: v,
              label: `${t(`vat.treatments.${v}`)} · ${t(`vat.rates.${v}`)}`
            }))
          }
        ]}
        onSubmit={(v) =>
          editing &&
          update.mutate(
            { id: editing.id, dueDate: v.dueDate, vatTreatment: v.vatTreatment },
            {
              onSuccess: (inv) => {
                toast.success(t('finance.inv.updated', { code: inv.code }));
                setEditing(null);
              },
              onError: failed
            }
          )
        }
      />
      <ConfirmDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('finance.inv.rejectTitle', { code: rejecting?.code ?? '' })}
        description={t('finance.inv.rejectBody')}
        confirmLabel={t('approvals.reject')}
        onConfirm={() => {
          if (!rejecting) return;
          decide.mutate(
            { id: rejecting.id, approve: false },
            { onSuccess: () => toast.success(t('finance.inv.rejected', { code: rejecting.code })), onError: failed }
          );
          setRejecting(null);
        }}
      />
      <FormDialog
        key={crediting?.id ?? 'credit'}
        open={crediting !== null}
        onClose={() => setCrediting(null)}
        title={crediting ? t('finance.cn.title', { code: crediting.code }) : ''}
        description={
          crediting
            ? `${t('finance.pay.balance', { v: f.money(openBalance(crediting)) })} · ${t('finance.cn.hint')} ${t('finance.cn.paidHint')}`
            : undefined
        }
        submitLabel={t('finance.cn.issue')}
        busy={credit.isPending}
        schema={creditNoteSchema(crediting ? creditRoom(crediting) : 0)}
        serverError={credit.error}
        fields={[
          { name: 'amount', label: t('finance.cn.amount'), type: 'amount', required: true },
          { name: 'reason', label: t('finance.cn.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          crediting &&
          credit.mutate(
            { id: crediting.id, amount: v.amount, reason: v.reason },
            {
              onSuccess: (inv) => {
                const note = inv.creditNotes?.[inv.creditNotes.length - 1];
                toast.success(t('finance.cn.issued', { code: note?.code ?? inv.code }), {
                  description: t('finance.cn.issuedBody')
                });
                setCrediting(null);
              },
              onError: failed
            }
          )
        }
      />
      {adding && <NewInvoiceDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
