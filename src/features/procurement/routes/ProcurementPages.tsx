import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  BadgeCheckIcon,
  BanIcon,
  CalendarClockIcon,
  CheckIcon,
  FileQuestionIcon,
  InboxIcon,
  PackageCheckIcon,
  PencilIcon,
  GitMergeIcon,
  PlusIcon,
  PrinterIcon,
  RotateCcwIcon,
  ScaleIcon,
  ScissorsIcon,
  SendIcon,
  ShoppingCartIcon,
  SplitIcon,
  TruckIcon,
  Undo2Icon,
  XIcon,
  ZapIcon
} from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { PurchaseOrder, PurchaseRequest, Rfq, Supplier } from '../../../types/operations';

import { systems } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { currentTime, daysFromNow } from '../../../lib/dates';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Field, Input } from '../../../components/ui/Input';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { usePurchaseOrders, usePurchaseRequests, useRfqs, useSuppliers } from '../../operations/api';

import { ProcurementWidgets } from '../components/ProcurementWidgets';
import { findRecord } from '../findRecord';
import {
  PurchaseOrderDetails,
  PurchaseRequestDetails,
  RfqDetails,
  SupplierDetails
} from '../components/ProcurementDetails';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { ReceiveDialog } from '../components/ReceiveDialog';
import { QuoteComparison } from '../components/QuoteComparison';
import { DirectOrderDialog } from '../components/DirectOrderDialog';
import { RecordQuotesDialog } from '../components/RecordQuotesDialog';
import { ManualPurchaseRequestDialog } from '../components/ManualPurchaseRequestDialog';
import { ConsolidationDialog } from '../components/ConsolidationDialog';
import { mayCall } from '../../../lib/accessPolicy';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { useNavigate } from '@tanstack/react-router';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { procurementRepository } from '../../../features/procurement/repository';
import { useMaterialRequestCode, useProjectCode, useSupplierById, useSupplierList } from '../../../hooks/useLookups';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import {
  matchesPurchaseOrderSearch,
  matchesPurchaseRequestSearch,
  parsePurchaseOrdersSearch,
  parsePurchaseRequestsSearch
} from '../../../lib/drilldownSearch';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';
import { poCancelSchema, poEtaSchema, supplierEditSchema, supplierKinds, supplierSchema } from '../schemas';
import { CostCentreSpend } from '../components/CostCentreSpend';
import { SUPPLIER_CURRENCIES } from '../../../types/fx';
import { CloseShortDialog, SupplierReturnDialog } from '../components/SupplierReturnDialog';
import { PoAllocationDialog } from '../components/PoAllocationDialog';
import { procurementDecisionBlocker, purchaseOrderBlocker } from '../approval';
import { errorText } from '../../../lib/api/errorText';
import { printLogoHtml } from '../../../config/brand';
import { PredictiveAlerts } from '../../ai/components/PredictiveAlerts';

export function PurchaseRequestsPage() {
  const mrCode = useMaterialRequestCode();
  const codeOf = useProjectCode();
  const allSuppliers = useSupplierList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<PurchaseRequest>();
  const { data, isLoading, isError, refetch } = usePurchaseRequests();
  const decide = useCommand(
    procurementRepository.decidePurchaseRequests,
    ({ ids, approve }: { ids: string[]; approve: boolean }) => ({ ids, approve })
  );
  const reopen = useCommand(procurementRepository.reopenPurchaseRequest, (id: string) => ({ id }));
  const submitDraft = useCommand(procurementRepository.submitPurchaseRequest, (id: string) => ({ id }));
  const makeRfq = useCommand(procurementRepository.createRfq);
  const [picking, setPicking] = useState<PurchaseRequest | null>(null);
  const [ordering, setOrdering] = useState<PurchaseRequest | null>(null);
  const [creating, setCreating] = useState(false);
  const [consolidating, setConsolidating] = useState(false);
  const canCreate = can('procurement', 'create');
  usePendingForm('purchaseRequest', () => {
    if (canCreate) setCreating(true);
  });
  const [picked, setPicked] = useState<string[]>([]);
  const [due, setDue] = useState(daysFromNow(7).slice(0, 10));
  const drill = useDrilldownSearch(parsePurchaseRequestsSearch);
  const rows = useMemo(
    () =>
      (data ?? [])
        .filter((r) => matchesPurchaseRequestSearch(r, drill.search))
        // Requests waiting for action (a decision or a submit) come first.
        .sort(
          (x, y) =>
            Number(y.status === 'pending' || y.status === 'draft') -
            Number(x.status === 'pending' || x.status === 'draft')
        ),
    [data, drill.search]
  );
  // A row click or a `?open=` link opens the request; a `?pr=` link (one request) opens it too.
  const [openId, setOpen] = useRecordParam();
  const shownId = openId ?? drill.search.pr ?? null;
  const shown = findRecord(data, shownId);
  const closeShown = () => (drill.search.pr ? drill.remove('pr') : setOpen(null));
  const chips: FilterChip[] = [
    ...(drill.search.pr ? [{ key: 'pr', label: t('drill.record'), value: drill.search.pr }] : []),
    ...(drill.search.status
      ? [{ key: 'status', label: t('drill.status'), value: t(`status.${drill.search.status}`) }]
      : []),
    ...(drill.search.project
      ? [{ key: 'project', label: t('drill.project'), value: codeOf(drill.search.project) || drill.search.project }]
      : [])
  ];
  // Segregation of duties: approve buttons only for a procurement approver, and never on their own request.
  const mayDecide = (r: PurchaseRequest) => !procurementDecisionBlocker(role, user.id, r.requestedBy);
  const canDecide = !procurementDecisionBlocker(role, user.id);
  const canRfq = can('procurement', 'create');
  const canSubmit = can('procurement', 'edit');
  const noAccess = t('common.noPermission');
  const count = (s: string) => f.number(rows.filter((r) => r.status === s).length);
  const run = (ids: string[], approve: boolean, clear?: () => void) =>
    decide.mutate(
      { ids, approve },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          clear?.();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  const columns = useMemo<ColumnDef<PurchaseRequest>[]>(
    () => [
      k.code(t('proc.pr.code'), (r) => r.code),
      k.code(
        t('proc.pr.source'),
        (r) => (r.reason ? t('opsForms.pr.manual') : r.projectId ? mrCode(r.mrId) : t('opsForms.pr.minStock')),
        'source'
      ),
      k.code(t('projects.col.code'), (r) => (r.projectId ? codeOf(r.projectId) : t('opsForms.pr.stock')), 'project'),
      k.money('value', t('proc.pr.value'), (r) => r.value),
      k.date('created', t('proc.pr.created'), (r) => r.createdAt),
      k.status('status', t('proc.pr.status'), (r) => r.status),
      k.actions((r) => prActions(r))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, role, user.id, canRfq, canSubmit, codeOf, mrCode, submitDraft.isPending]
  );

  /** PRC-02: an order without an RFQ; before the approval only in an emergency. */
  function orderButton(r: PurchaseRequest, fromDetails: boolean) {
    return (
      canRfq && (
        <Button
          size="xs"
          variant="ghost"
          icon={<ZapIcon />}
          onClick={() => {
            if (fromDetails) closeShown();
            setOrdering(r);
          }}
        >
          {t(r.status === 'approved' ? 'proc.direct.open' : 'proc.direct.openEmergency')}
        </Button>
      )
    );
  }

  function prActions(r: PurchaseRequest, fromDetails = false) {
    return r.status === 'draft' ? (
      <Button
        size="xs"
        icon={<SendIcon />}
        loading={submitDraft.isPending && submitDraft.variables === r.id}
        disabledReason={canSubmit ? undefined : noAccess}
        onClick={() =>
          submitDraft.mutate(r.id, {
            onSuccess: () => toast.success(t('proc.pr.submittedToast', { code: r.code })),
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      >
        {t('proc.pr.submit')}
      </Button>
    ) : r.status === 'pending' ? (
      mayDecide(r) ? (
        <>
          {orderButton(r, fromDetails)}
          <Button size="xs" variant="primary" icon={<CheckIcon />} onClick={() => run([r.id], true)}>
            {t('approvals.approve')}
          </Button>
          <Button size="xs" variant="ghost" icon={<XIcon />} onClick={() => run([r.id], false)}>
            {t('approvals.reject')}
          </Button>
        </>
      ) : (
        <>
          <span className="text-xs text-fg-subtle">
            {t(r.requestedBy === user.id ? 'proc.rules.ownRequestHint' : 'proc.rules.awaitingApprover')}
          </span>
          {orderButton(r, fromDetails)}
        </>
      )
    ) : r.status === 'approved' ? (
      <>
        <Button
          size="xs"
          icon={<SendIcon />}
          disabledReason={canRfq ? undefined : noAccess}
          onClick={() => {
            if (fromDetails) closeShown();
            setPicked([]);
            setPicking(r);
          }}
        >
          {t('proc.pr.createRfq')}
        </Button>
        {orderButton(r, fromDetails)}
      </>
    ) : r.status === 'rejected' ? (
      <Button
        size="xs"
        icon={<RotateCcwIcon />}
        disabledReason={canRfq ? undefined : noAccess}
        onClick={() =>
          reopen.mutate(r.id, {
            onSuccess: () => toast.success(t('proc.pr.resubmitted', { code: r.code })),
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      >
        {t('proc.pr.resubmit')}
      </Button>
    ) : null;
  }

  return (
    <div className={page}>
      <PageHeader
        title={t('proc.pr.title')}
        description={t('proc.pr.subtitle')}
        actions={
          <>
            {mayCall(role, 'procurement', 'consolidateMaterialLines', false) && (
              <Button size="sm" icon={<GitMergeIcon />} onClick={() => setConsolidating(true)}>
                {t('proc.consolidate.title')}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setCreating(true)}
              disabledReason={canCreate ? undefined : noAccess}
            >
              {t('opsForms.pr.new')}
            </Button>
          </>
        }
      />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.pending'), value: count('pending') },
          { label: t('status.approved'), value: count('approved'), sub: t('proc.pr.needRfq') },
          { label: t('status.rfq'), value: count('rfq') },
          { label: t('status.ordered'), value: count('ordered') }
        ]}
      />

      <DataTable<PurchaseRequest>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="purchase-requests"
        exportTitle={t('proc.pr.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.pr.search')}
        onRowClick={(r) => setOpen(r.id)}
        filters={[
          {
            columnId: 'status',
            label: t('proc.pr.status'),
            options: ['draft', 'pending', 'approved', 'rfq', 'ordered', 'rejected', 'merged'].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          }
        ]}
        bulkActions={(selected, clear) =>
          canDecide ? (
            <Button
              size="xs"
              icon={<CheckIcon />}
              onClick={() =>
                run(
                  selected.filter((s) => s.status === 'pending' && mayDecide(s)).map((s) => s.id),
                  true,
                  clear
                )
              }
            >
              {t('approvals.approve')}
            </Button>
          ) : null
        }
        emptyState={
          <EmptyState icon={ShoppingCartIcon} title={t('proc.pr.emptyTitle')} description={t('proc.pr.emptyBody')} />
        }
      />

      <PurchaseRequestDetails
        pr={shown}
        open={shownId !== null && !isLoading}
        onClose={closeShown}
        actions={shown ? prActions(shown, true) : undefined}
      />
      {ordering && <DirectOrderDialog key={ordering.id} pr={ordering} onClose={() => setOrdering(null)} />}
      <CostCentreSpend requests={data ?? []} />
      <ManualPurchaseRequestDialog open={creating} onClose={() => setCreating(false)} />
      <ConsolidationDialog open={consolidating} onClose={() => setConsolidating(false)} />
      <Dialog
        open={picking !== null}
        onClose={() => setPicking(null)}
        size="lg"
        title={t('proc.pr.createRfq')}
        description={picking?.code}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setPicking(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<SendIcon />}
              loading={makeRfq.isPending}
              disabled={picked.length === 0}
              onClick={() =>
                picking &&
                makeRfq.mutate(
                  { id: picking.id, supplierIds: picked, due: new Date(due).toISOString() },
                  {
                    onSuccess: (rfq) => {
                      toast.success(t('proc.rfq.sentToast', { code: rfq.code, n: f.number(picked.length) }));
                      setPicking(null);
                    },
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {t('proc.rfq.send')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t('proc.rfq.due')} htmlFor="rfq-due">
            <Input id="rfq-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[13px]">
            {allSuppliers
              .filter((s) => s.status === 'active')
              .map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-[var(--color-accent)]"
                      checked={picked.includes(s.id)}
                      onChange={(e) =>
                        setPicked((v) => (e.target.checked ? [...v, s.id] : v.filter((x) => x !== s.id)))
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{f.l(s.name)}</span>
                    <span className="text-xs tabular-nums text-fg-subtle">
                      ★ {f.number(s.rating)} · {t('proc.sup.days', { n: f.number(s.leadDays) })}
                    </span>
                  </label>
                </li>
              ))}
          </ul>
        </div>
      </Dialog>
    </div>
  );
}

export function SuppliersPage() {
  const allSuppliers = useSupplierList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Supplier>();
  const { data, isLoading, isError, refetch } = useSuppliers();
  const orders = usePurchaseOrders();
  const [openId, setOpen] = useRecordParam();
  const viewing = findRecord(data, openId);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const add = useCommand(procurementRepository.addSupplier);
  const save = useCommand(procurementRepository.updateSupplier, undefined, { editing: editing?.id });
  const canEditSupplier = can('procurement', 'edit');
  const terms = Array.from(new Map(allSuppliers.map((x) => [x.paymentTerms.en, x.paymentTerms])).values());

  const columns = useMemo<ColumnDef<Supplier>[]>(
    () => [
      k.code(t('proc.sup.code'), (r) => r.code),
      k.text('name', t('proc.sup.name'), (r) => f.l(r.name), true),
      k.systems(t('proc.sup.categories'), (r) => r.categories),
      k.number('rating', t('proc.sup.rating'), (r) => r.rating),
      k.number('lead', t('proc.sup.lead'), (r) => r.leadDays),
      k.text('terms', t('proc.sup.terms'), (r) => f.l(r.paymentTerms)),
      k.text('contact', t('proc.sup.contact'), (r) => f.l(r.contact)),
      k.phone('phone', t('common.phone'), (r) => r.phone),
      k.label(
        'country',
        t('proc.sup.country'),
        (r) => r.country,
        (r) => t(`proc.sup.c.${r.country}`)
      ),
      k.text('currency', t('proc.sup.currency'), (r) => r.currency ?? 'AED'),
      k.label(
        'kind',
        t('proc.sup.kind'),
        (r) => r.kind ?? 'both',
        (r) => t(`proc.sup.kinds.${r.kind ?? 'both'}`)
      ),
      k.status('status', t('proc.sup.status'), (r) => r.status)
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('proc.sup.title')}
        description={t('proc.sup.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('procurement', 'create') ? undefined : t('common.noPermission')}
          >
            {t('proc.sup.new')}
          </Button>
        }
      />
      <DataTable<Supplier>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="suppliers"
        exportName="suppliers"
        exportTitle={t('proc.sup.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.sup.search')}
        onRowClick={(r) => setOpen(r.id)}
        filters={[
          {
            columnId: 'country',
            label: t('proc.sup.country'),
            options: ['AE', 'DE', 'CN'].map((v) => ({ value: v, label: t(`proc.sup.c.${v}`) }))
          },
          {
            columnId: 'status',
            label: t('proc.sup.status'),
            options: ['active', 'inactive', 'pending'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={TruckIcon} title={t('proc.sup.emptyTitle')} />}
      />

      <FormDialog
        schema={supplierSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('proc.sup.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        initial={{ currency: 'AED', kind: 'both' }}
        fields={[
          { name: 'name', label: t('proc.sup.name'), required: true, full: true },
          {
            name: 'category',
            label: t('proc.sup.categories'),
            type: 'select',
            required: true,
            options: systems.map((x) => ({ value: x.id, label: f.l(x.label) }))
          },
          {
            name: 'country',
            label: t('proc.sup.country'),
            type: 'select',
            required: true,
            options: ['AE', 'DE', 'CN'].map((v) => ({ value: v, label: t(`proc.sup.c.${v}`) }))
          },
          {
            name: 'currency',
            label: t('proc.sup.currency'),
            type: 'select',
            required: true,
            hint: t('proc.sup.currencyHint'),
            options: SUPPLIER_CURRENCIES.map((c) => ({ value: c, label: c }))
          },
          {
            name: 'kind',
            label: t('proc.sup.kind'),
            type: 'select',
            required: true,
            options: supplierKinds.map((v) => ({ value: v, label: t(`proc.sup.kinds.${v}`) }))
          },
          { name: 'trn', label: t('proc.sup.trn'), hint: t('proc.sup.trnHint') },
          { name: 'contact', label: t('proc.sup.contact'), required: true },
          { name: 'phone', label: t('partners.col.phone'), required: true },
          { name: 'email', label: t('lead.email'), required: true },
          { name: 'leadDays', label: t('proc.sup.lead'), type: 'quantity', required: true },
          { name: 'bankName', label: t('proc.sup.bankName') },
          { name: 'iban', label: t('proc.sup.iban'), hint: t('proc.sup.ibanHint') },
          { name: 'swift', label: t('proc.sup.swift'), hint: t('proc.sup.swiftHint') },
          {
            name: 'terms',
            label: t('proc.sup.terms'),
            type: 'select',
            required: true,
            full: true,
            options: terms.map((x) => ({ value: x.en, label: f.l(x) }))
          }
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              name: { en: v.name, ar: v.name },
              categories: [v.category as SystemId],
              country: v.country,
              currency: v.currency,
              contact: { en: v.contact, ar: v.contact },
              phone: v.phone,
              email: v.email,
              leadDays: v.leadDays,
              kind: v.kind,
              trn: v.trn ?? '',
              paymentTerms: terms.find((x) => x.en === v.terms) ?? terms[0],
              bankName: v.bankName || undefined,
              iban: v.iban || undefined,
              swift: v.swift || undefined
            },
            {
              onSuccess: () => {
                toast.success(t('proc.sup.addedPending'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={editing?.id ?? 'none'}
        schema={supplierEditSchema}
        serverError={save.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('opsForms.supplier.edit')}
        description={editing?.code}
        submitLabel={t('common.save')}
        busy={save.isPending}
        initial={
          editing
            ? {
                name: f.l(editing.name),
                category: editing.categories[0] ?? '',
                country: editing.country,
                currency: editing.currency ?? 'AED',
                contact: f.l(editing.contact),
                phone: editing.phone,
                email: editing.email,
                leadDays: String(editing.leadDays),
                terms: editing.paymentTerms.en,
                kind: editing.kind ?? 'both',
                trn: editing.trn ?? '',
                status: editing.status,
                risk: editing.highRisk ? 'high' : 'normal',
                bankName: editing.bankName ?? '',
                iban: editing.iban ?? '',
                swift: editing.swift ?? ''
              }
            : undefined
        }
        fields={[
          { name: 'name', label: t('proc.sup.name'), required: true, full: true },
          {
            name: 'category',
            label: t('proc.sup.categories'),
            type: 'select',
            required: true,
            hint: editing && editing.categories.length > 1 ? t('opsForms.supplier.categoriesHint') : undefined,
            options: systems.map((x) => ({ value: x.id, label: f.l(x.label) }))
          },
          {
            name: 'country',
            label: t('proc.sup.country'),
            type: 'select',
            required: true,
            options: ['AE', 'DE', 'CN'].map((v) => ({ value: v, label: t(`proc.sup.c.${v}`) }))
          },
          {
            name: 'currency',
            label: t('proc.sup.currency'),
            type: 'select',
            required: true,
            hint: t('proc.sup.currencyHint'),
            options: SUPPLIER_CURRENCIES.map((c) => ({ value: c, label: c }))
          },
          {
            name: 'kind',
            label: t('proc.sup.kind'),
            type: 'select',
            required: true,
            options: supplierKinds.map((v) => ({ value: v, label: t(`proc.sup.kinds.${v}`) }))
          },
          { name: 'trn', label: t('proc.sup.trn'), hint: t('proc.sup.trnHint') },
          { name: 'contact', label: t('proc.sup.contact'), required: true },
          { name: 'phone', label: t('partners.col.phone'), required: true },
          { name: 'email', label: t('lead.email'), required: true },
          { name: 'leadDays', label: t('proc.sup.lead'), type: 'quantity', required: true },
          { name: 'bankName', label: t('proc.sup.bankName') },
          { name: 'iban', label: t('proc.sup.iban'), hint: t('proc.sup.ibanHint') },
          { name: 'swift', label: t('proc.sup.swift'), hint: t('proc.sup.swiftHint') },
          {
            name: 'terms',
            label: t('proc.sup.terms'),
            type: 'select',
            required: true,
            options: terms.map((x) => ({ value: x.en, label: f.l(x) }))
          },
          {
            name: 'status',
            label: t('proc.sup.status'),
            type: 'select',
            required: true,
            hint: t('opsForms.supplier.statusHint'),
            options: (editing?.status === 'pending' ? ['pending'] : ['active', 'inactive']).map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          },
          {
            name: 'risk',
            label: t('proc.sup.risk'),
            type: 'select',
            required: true,
            hint: t('proc.sup.riskHint'),
            options: (['normal', 'high'] as const).map((v) => ({ value: v, label: t(`proc.sup.risks.${v}`) }))
          }
        ]}
        onSubmit={(v) => {
          if (!editing) return;
          const keep = editing.categories.filter((c) => c !== v.category);
          const name = f.l(editing.name) === v.name ? editing.name : { en: v.name, ar: v.name };
          const contact = f.l(editing.contact) === v.contact ? editing.contact : { en: v.contact, ar: v.contact };
          save.mutate(
            {
              id: editing.id,
              name,
              categories: [v.category as SystemId, ...keep],
              country: v.country,
              currency: v.currency,
              contact,
              phone: v.phone,
              email: v.email,
              leadDays: v.leadDays,
              kind: v.kind,
              trn: v.trn ?? '',
              paymentTerms: terms.find((x) => x.en === v.terms) ?? editing.paymentTerms,
              status: v.status,
              highRisk: v.risk === 'high',
              bankName: v.bankName ?? '',
              iban: v.iban ?? '',
              swift: v.swift ?? ''
            },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      />
      <SupplierDetails
        supplier={viewing}
        orders={orders.data ?? []}
        open={openId !== null && !isLoading && editing === null}
        onClose={() => setOpen(null)}
        actions={
          <Button
            size="sm"
            icon={<PencilIcon />}
            disabledReason={canEditSupplier ? undefined : t('common.noPermission')}
            onClick={() => setEditing(viewing ?? null)}
          >
            {t('opsForms.supplier.edit')}
          </Button>
        }
      />
    </div>
  );
}

export function RfqsPage() {
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Rfq>();
  const { data, isLoading, isError, refetch } = useRfqs();
  const [recording, setRecording] = useState<Rfq | null>(null);
  const navigate = useNavigate();
  const [openId, setOpenId] = useRecordParam();
  const rows = data ?? [];
  const rfq = findRecord(rows, openId);
  const canEdit = can('procurement', 'edit');

  const columns = useMemo<ColumnDef<Rfq>[]>(
    () => [
      k.code(t('proc.rfq.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.number('suppliers', t('proc.rfq.suppliers'), (r) => r.supplierIds.length),
      k.number('quotes', t('proc.rfq.quotes'), (r) => r.quotes.length),
      k.date('due', t('proc.rfq.due'), (r) => r.dueDate),
      k.text('awarded', t('proc.rfq.awarded'), (r) =>
        r.awardedTo ? f.l(supplierById(r.awardedTo)?.name) : r.status === 'awarded' ? t('proc.cmp.several') : '—'
      ),
      k.status('status', t('proc.rfq.status'), (r) => r.status),
      k.actions((r) =>
        r.status === 'sent' ? (
          <Button
            size="xs"
            icon={<InboxIcon />}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={(e) => {
              e.stopPropagation();
              setRecording(r);
            }}
          >
            {t('proc.rfq.collect')}
          </Button>
        ) : (
          <Button
            size="xs"
            variant={r.status === 'quoted' ? 'primary' : 'secondary'}
            icon={<ScaleIcon />}
            onClick={() => setOpenId(r.id)}
          >
            {t('proc.rfq.compare')}
          </Button>
        )
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, codeOf, supplierById]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('proc.rfq.title')}
        description={t('proc.rfq.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            disabledReason={can('procurement', 'create') ? undefined : t('common.noPermission')}
            onClick={() => void navigate({ to: '/procurement/requests', search: { status: 'approved' } })}
          >
            {t('opsForms.rfq.new')}
          </Button>
        }
      />
      <DataTable<Rfq>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="rfqs"
        onRowClick={(r) => setOpenId(r.id)}
        exportTitle={t('proc.rfq.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.rfq.search')}
        filters={[
          {
            columnId: 'status',
            label: t('proc.rfq.status'),
            options: ['sent', 'quoted', 'awarded'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={
          <EmptyState icon={FileQuestionIcon} title={t('proc.rfq.emptyTitle')} description={t('proc.rfq.emptyBody')} />
        }
      />

      <RecordQuotesDialog rfq={recording} onClose={() => setRecording(null)} />
      <RfqDetails rfq={rfq} open={openId !== null && !isLoading} onClose={() => setOpenId(null)}>
        {rfq && rfq.quotes.length > 0 && (
          <QuoteComparison
            rfq={rfq}
            canAward={can('procurement', 'create')}
            onDone={() => setOpenId(null)}
            onRevise={() => {
              setOpenId(null);
              setRecording(rfq);
            }}
          />
        )}
      </RfqDetails>
    </div>
  );
}

function printPo(
  po: PurchaseOrder,
  f: ReturnType<typeof useFormat>,
  t: (k: string) => string,
  s: Supplier | undefined,
  projectCode: string
) {
  const money = (v: number) => escapeHtml(f.money(v));
  const lines = po.lines
    .map(
      (l) =>
        `<tr><td>${escapeHtml(f.l(l.name))}</td><td>${escapeHtml(l.model)}</td><td>${l.qty}</td><td>${money(l.unitPrice)}</td><td>${money(l.qty * l.unitPrice)}</td></tr>`
    )
    .join('');
  printHtml(
    po.code,
    f.isRtl,
    `${printLogoHtml()}<h1>${escapeHtml(t('proc.po.doc'))} ${po.code}</h1>
    <p>${escapeHtml(t('proc.sup.name'))}: ${escapeHtml(f.l(s?.name))} · ${escapeHtml(s?.email ?? '')}</p>
    <p>${escapeHtml(t('projects.col.code'))}: ${escapeHtml(projectCode)} · ${escapeHtml(t('proc.po.eta'))}: ${escapeHtml(f.date(po.eta))}</p>
    <table><thead><tr><th>${escapeHtml(t('materials.col.name'))}</th><th>${escapeHtml(t('materials.col.model'))}</th><th>${escapeHtml(t('boq.col.qty'))}</th><th>${escapeHtml(t('proc.po.unit'))}</th><th>${escapeHtml(t('common.total'))}</th></tr></thead><tbody>${lines}</tbody></table>
    <p class="total">${escapeHtml(t('common.total'))}: ${money(po.total)}</p><p>${escapeHtml(t('proc.sup.terms'))}: ${escapeHtml(f.l(po.paymentTerms))}</p>`
  );
}

export function PurchaseOrdersPage() {
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<PurchaseOrder>();
  const { data, isLoading, isError, refetch } = usePurchaseOrders();
  const decide = useCommand(
    procurementRepository.decidePurchaseOrders,
    ({ id, approve }: { id: string; approve: boolean }) => ({ ids: [id], approve })
  );
  const setDirect = useCommand(procurementRepository.setDirectToSite);
  const updateEta = useCommand(procurementRepository.updatePurchaseOrder);
  const cancelPo = useCommand(procurementRepository.cancelPurchaseOrder);
  const [rescheduling, setRescheduling] = useState<PurchaseOrder | null>(null);
  const [cancelling, setCancelling] = useState<PurchaseOrder | null>(null);
  const [closingShort, setClosingShort] = useState<PurchaseOrder | null>(null);
  /** PRC-01: an order whose lines are being split across projects, cost centres and stock. */
  const [splitting, setSplitting] = useState<PurchaseOrder | null>(null);
  const [returning, setReturning] = useState<PurchaseOrder | null>(null);
  const canEditPo = can('procurement', 'edit');
  const drill = useDrilldownSearch(parsePurchaseOrdersSearch);
  const nowIso = useMemo(() => new Date(currentTime()).toISOString(), []);
  const rows = useMemo(
    () => (data ?? []).filter((r) => matchesPurchaseOrderSearch(r, drill.search, nowIso)),
    [data, drill.search, nowIso]
  );
  const { status, supplier, project, late, po } = drill.search;
  // A row click or a `?open=` link opens the order; a `?po=` link (one order) opens it too.
  const [openId, setOpen] = useRecordParam();
  const shownId = openId ?? po ?? null;
  const shown = findRecord(data, shownId);
  const closeShown = () => (po ? drill.remove('po') : setOpen(null));
  /** From the details dialog, a button that opens a form closes the details first. */
  const opener = (fromDetails: boolean, open: () => void) => () => {
    if (fromDetails) closeShown();
    open();
  };
  const chips: FilterChip[] = [
    ...(po ? [{ key: 'po', label: t('drill.order'), value: (data ?? []).find((r) => r.id === po)?.code ?? po }] : []),
    ...(status ? [{ key: 'status', label: t('drill.status'), value: t(`status.${status}`) }] : []),
    ...(supplier
      ? [{ key: 'supplier', label: t('drill.supplier'), value: f.l(supplierById(supplier)?.name) || supplier }]
      : []),
    ...(project ? [{ key: 'project', label: t('drill.project'), value: codeOf(project) || project }] : []),
    ...(late ? [{ key: 'late', label: t('drill.eta'), value: t('drill.late') }] : [])
  ];
  // An approver role, never the person who awarded the order.
  const reasonFor = (r: PurchaseOrder) => {
    const blocked = purchaseOrderBlocker(r, role, user.id);
    return blocked ? t(blocked) : undefined;
  };
  const value = rows.filter((r) => r.status === 'approved').reduce((s, r) => s + r.total, 0);

  const columns = useMemo<ColumnDef<PurchaseOrder>[]>(
    () => [
      k.code(t('proc.po.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.label(
        'supplier',
        t('proc.sup.name'),
        (r) => r.supplierId,
        (r) => f.l(supplierById(r.supplierId)?.name)
      ),
      k.money('total', t('proc.po.total'), (r) => r.total),
      k.date('eta', t('proc.po.eta'), (r) => r.eta),
      k.status('status', t('proc.po.status'), (r) => r.status),
      k.status('delivery', t('proc.po.delivery'), (r) => r.delivery),
      k.actions((r) => poActions(r))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, role, user.id, codeOf, supplierById, canEditPo, setDirect.pendingInputs]
  );

  function poActions(r: PurchaseOrder, fromDetails = false) {
    return (
      <>
        {r.status === 'pendingApproval' && (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={reasonFor(r)}
              onClick={() =>
                decide.mutate(
                  { id: r.id, approve: true },
                  {
                    onSuccess: () => toast.success(t('proc.po.approvedToast', { code: r.code })),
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
              disabledReason={reasonFor(r)}
              onClick={() =>
                decide.mutate(
                  { id: r.id, approve: false },
                  {
                    onSuccess: () => toast.success(t('proc.po.rejectedToast', { code: r.code })),
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {t('approvals.reject')}
            </Button>
          </>
        )}
        {r.delivery === 'ordered' && r.projectId && r.status !== 'rejected' && r.status !== 'cancelled' && (
          <Button
            size="xs"
            variant={r.directToSite ? 'soft' : 'ghost'}
            aria-pressed={Boolean(r.directToSite)}
            loading={setDirect.pendingInputs.some((v) => v.id === r.id)}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={() =>
              setDirect.mutate(
                { id: r.id, direct: !r.directToSite },
                {
                  onSuccess: () =>
                    toast.success(t(r.directToSite ? 'opsForms.po.toStore' : 'opsForms.po.toSite', { code: r.code })),
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('proc.directToSite')}
          </Button>
        )}
        {r.status !== 'rejected' && r.status !== 'cancelled' && r.delivery !== 'delivered' && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('opsForms.po.reschedule')}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={opener(fromDetails, () => setRescheduling(r))}
          >
            <CalendarClockIcon />
          </Button>
        )}
        {r.status !== 'rejected' && r.status !== 'cancelled' && r.delivery === 'ordered' && !r.siteReceipt && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('opsForms.po.cancel')}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={opener(fromDetails, () => setCancelling(r))}
          >
            <BanIcon />
          </Button>
        )}
        {(r.status === 'pendingApproval' || r.status === 'approved') && r.lines.some((l) => l.received === 0) && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('proc.alloc.title', { code: r.code })}
            title={t('proc.alloc.action')}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={opener(fromDetails, () => setSplitting(r))}
          >
            <SplitIcon />
          </Button>
        )}
        {r.status === 'approved' && r.delivery === 'partial' && !r.directToSite && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('finForms.closeShort.title', { code: r.code })}
            title={t('finForms.closeShort.action')}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={opener(fromDetails, () => setClosingShort(r))}
          >
            <ScissorsIcon />
          </Button>
        )}
        {r.status === 'approved' && !r.directToSite && r.lines.some((l) => l.received > 0) && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('finForms.supplierReturn.title', { code: r.code })}
            title={t('finForms.supplierReturn.action')}
            disabledReason={canEditPo ? undefined : t('common.noPermission')}
            onClick={opener(fromDetails, () => setReturning(r))}
          >
            <Undo2Icon />
          </Button>
        )}
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('proc.po.print')}
          onClick={() => printPo(r, f, t, supplierById(r.supplierId), codeOf(r.projectId))}
        >
          <PrinterIcon />
        </Button>
      </>
    );
  }

  return (
    <div className={page}>
      <PageHeader title={t('proc.po.title')} description={t('proc.po.subtitle')} />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('status.pendingApproval'),
            value: f.number(rows.filter((r) => r.status === 'pendingApproval').length)
          },
          { label: t('status.approved'), value: f.money(value, { compact: true }) },
          { label: t('status.partial'), value: f.number(rows.filter((r) => r.delivery === 'partial').length) },
          { label: t('status.delivered'), value: f.number(rows.filter((r) => r.delivery === 'delivered').length) }
        ]}
      />

      <DataTable<PurchaseOrder>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="purchase-orders"
        importEntity="purchaseOrders"
        exportTitle={t('proc.po.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.po.search')}
        onRowClick={(r) => setOpen(r.id)}
        filters={[
          {
            columnId: 'status',
            label: t('proc.po.status'),
            options: ['pendingApproval', 'approved', 'rejected', 'cancelled'].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          },
          {
            columnId: 'delivery',
            label: t('proc.po.delivery'),
            options: ['ordered', 'partial', 'delivered'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={
          <EmptyState icon={ShoppingCartIcon} title={t('proc.po.emptyTitle')} description={t('proc.po.emptyBody')} />
        }
      />

      <PurchaseOrderDetails
        po={shown}
        open={shownId !== null && !isLoading}
        onClose={closeShown}
        actions={shown ? poActions(shown, true) : undefined}
      />
      <FormDialog
        key={`eta-${rescheduling?.id ?? 'none'}`}
        schema={poEtaSchema}
        serverError={updateEta.error}
        open={rescheduling !== null}
        onClose={() => setRescheduling(null)}
        title={t('opsForms.po.reschedule')}
        description={rescheduling?.code}
        submitLabel={t('common.save')}
        busy={updateEta.isPending}
        initial={rescheduling ? { eta: rescheduling.eta.slice(0, 10) } : undefined}
        fields={[{ name: 'eta', label: t('proc.po.eta'), type: 'date', required: true, full: true }]}
        onSubmit={(v) =>
          rescheduling &&
          updateEta.mutate(
            { id: rescheduling.id, eta: v.eta },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setRescheduling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <CloseShortDialog po={closingShort} onClose={() => setClosingShort(null)} />
      <PoAllocationDialog order={splitting} onClose={() => setSplitting(null)} />
      <SupplierReturnDialog po={returning} onClose={() => setReturning(null)} />
      <FormDialog
        key={`cancel-${cancelling?.id ?? 'none'}`}
        schema={poCancelSchema}
        serverError={cancelPo.error}
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('opsForms.po.cancel')}
        description={t('opsForms.po.cancelHint', { code: cancelling?.code ?? '' })}
        submitLabel={t('opsForms.po.cancel')}
        submitTone="danger"
        busy={cancelPo.isPending}
        fields={[{ name: 'reason', label: t('opsForms.po.reason'), type: 'textarea', required: true }]}
        onSubmit={(v) =>
          cancelling &&
          cancelPo.mutate(
            { id: cancelling.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('opsForms.po.cancelledToast', { code: cancelling.code }));
                setCancelling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}

export function DeliveriesPage() {
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<PurchaseOrder>();
  const { data, isLoading, isError, refetch } = usePurchaseOrders();
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [openId, setOpen] = useRecordParam();
  const viewing = findRecord(data, openId);
  const rows = useMemo(() => (data ?? []).filter((o) => o.status === 'approved'), [data]);
  const canReceive = can('procurement', 'edit');
  const receiveButton = (r: PurchaseOrder, fromDetails = false) =>
    r.delivery === 'delivered' ? null : (
      <Button
        size="xs"
        icon={<PackageCheckIcon />}
        disabledReason={
          r.directToSite ? t('proc.directSite.awaitingSite') : canReceive ? undefined : t('common.noPermission')
        }
        onClick={() => {
          if (fromDetails) setOpen(null);
          setReceiving(r);
        }}
      >
        {r.directToSite ? t('proc.confirmSiteReceipt') : t('store.in.receive')}
      </Button>
    );

  const columns = useMemo<ColumnDef<PurchaseOrder>[]>(
    () => [
      k.code(t('proc.po.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.label(
        'supplier',
        t('proc.sup.name'),
        (r) => r.supplierId,
        (r) => f.l(supplierById(r.supplierId)?.name)
      ),
      k.date('eta', t('proc.po.eta'), (r) => r.eta),
      k.progress(
        'received',
        t('proc.del.received'),
        (r) =>
          (r.lines.reduce((s, l) => s + l.received, 0) /
            Math.max(
              1,
              r.lines.reduce((s, l) => s + l.qty, 0)
            )) *
          100
      ),
      k.status('delivery', t('proc.po.delivery'), (r) => r.delivery),
      k.actions((r) => receiveButton(r))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canReceive, codeOf, supplierById]
  );

  return (
    <div className={page}>
      <PageHeader title={t('proc.del.title')} description={t('proc.del.subtitle')} />
      <DataTable<PurchaseOrder>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="deliveries"
        onRowClick={(r) => setOpen(r.id)}
        exportTitle={t('proc.del.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.po.search')}
        filters={[
          {
            columnId: 'delivery',
            label: t('proc.po.delivery'),
            options: ['ordered', 'partial', 'delivered'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={TruckIcon} title={t('proc.del.emptyTitle')} />}
      />

      <ReceiveDialog po={receiving} onClose={() => setReceiving(null)} />
      <PurchaseOrderDetails
        po={viewing}
        open={openId !== null && !isLoading}
        onClose={() => setOpen(null)}
        actions={viewing ? receiveButton(viewing, true) : undefined}
      />
    </div>
  );
}

export function MaterialApprovalPage() {
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<PurchaseOrder>();
  const { data, isLoading, isError, refetch } = usePurchaseOrders();
  const decide = useCommand(
    procurementRepository.decideMaterialApprovals,
    ({ id, approve }: { id: string; approve: boolean }) => ({ ids: [id], approve })
  );
  const [openId, setOpen] = useRecordParam();
  const viewing = findRecord(data, openId);
  const rows = useMemo(() => (data ?? []).filter((o) => o.delivery !== 'ordered'), [data]);
  const reason = can('technical', 'approve') ? undefined : t('proc.mat.onlyTechnical');
  const decideButtons = (r: PurchaseOrder) =>
    r.materialApproval !== 'pending' ? null : (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<BadgeCheckIcon />}
          disabledReason={reason}
          onClick={() =>
            decide.mutate(
              { id: r.id, approve: true },
              {
                onSuccess: () => toast.success(t('common.updated')),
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
          disabledReason={reason}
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

  const columns = useMemo<ColumnDef<PurchaseOrder>[]>(
    () => [
      k.code(t('proc.po.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.label(
        'supplier',
        t('proc.sup.name'),
        (r) => r.supplierId,
        (r) => f.l(supplierById(r.supplierId)?.name)
      ),
      k.number('lines', t('tech.mr.lines'), (r) => r.lines.length),
      k.status('delivery', t('proc.po.delivery'), (r) => r.delivery),
      k.status('approval', t('proc.mat.approval'), (r) => r.materialApproval),
      k.actions((r) => decideButtons(r))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, reason, codeOf, supplierById]
  );

  return (
    <div className={page}>
      <PageHeader title={t('proc.mat.title')} description={t('proc.mat.subtitle')} />
      <DataTable<PurchaseOrder>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="material-approval"
        onRowClick={(r) => setOpen(r.id)}
        exportTitle={t('proc.mat.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('proc.po.search')}
        filters={[
          {
            columnId: 'approval',
            label: t('proc.mat.approval'),
            options: ['pending', 'approved', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={BadgeCheckIcon} title={t('proc.mat.emptyTitle')} />}
      />
      <PurchaseOrderDetails
        po={viewing}
        open={openId !== null && !isLoading}
        onClose={() => setOpen(null)}
        actions={viewing ? decideButtons(viewing) : undefined}
      />
    </div>
  );
}

export function ProcurementDashboard() {
  const { t } = useTranslation();
  return (
    <div className={page}>
      <PageHeader
        title={t('opsDash.procTitle')}
        description={t('opsDash.procSub')}
        actions={<DrilldownLink route="/procurement/shortages" label={t('shortage.title')} />}
      />
      <PredictiveAlerts kinds={['stockShortage']} />
      <ProcurementWidgets />
    </div>
  );
}
