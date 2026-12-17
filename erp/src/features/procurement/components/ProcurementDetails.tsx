import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { systemById } from '../../../config/systems';
import { useGoodsReceipts, usePurchaseOrders, useRfqs } from '../../operations/api';
import type { PurchaseOrder, PurchaseRequest, Rfq, Supplier } from '../../../types/operations';
import { useFormat } from '../../../lib/format';
import { SupplierBankPanel } from './SupplierBankPanel';
import {
  SupplierAccountsPanel,
  SupplierDocumentsPanel,
  SupplierPriceListPanel,
  SupplierRatingBasis
} from './SupplierRecordsPanels';
import { SupplierApprovalPanel, SupplierChanges, SupplierPrices } from './SupplierControls';
import { useListLabel } from '../../../hooks/useFixedLists';
import { useEmployeeById, useMaterialRequestList, useProjectCode, useSupplierById } from '../../../hooks/useLookups';
import { RecordDetails, type RecordLink } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OperationsChain } from '../../operations/components/OperationsChain';

/** Shown when a link names a record that no longer exists or the role cannot see. */
export function MissingRecord({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <RecordDetails open={open} onClose={onClose} title={t('records.details')} fields={[]} size="md">
      <p className="text-[13px] text-fg-subtle">{t('records.notFound')}</p>
    </RecordDetails>
  );
}

const note = 'rounded-lg border border-line bg-surface-2/40 px-3 py-2 text-[13px]';

function projectLink(t: (k: string) => string, projectId: string | undefined, code: string): RecordLink[] {
  return projectId ? [{ label: `${t('chain.project')} ${code}`, to: `/projects/${projectId}` }] : [];
}

/** A purchase order: supplier, amounts, dates, both statuses, its lines and the chain it belongs to. */
export function PurchaseOrderDetails({
  po,
  open,
  onClose,
  actions,
  children
}: {
  po: PurchaseOrder | undefined;
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const employeeById = useEmployeeById();
  const receipts = useGoodsReceipts();
  const centreName = useListLabel('costCentres');
  if (!po) return <MissingRecord open={open} onClose={onClose} />;
  // PRC-01: who each line is for, when it is split.
  const shares = (l: PurchaseOrder['lines'][number]) =>
    l.allocations?.length
      ? l.allocations
          .map(
            (r) =>
              `${r.projectId ? codeOf(r.projectId) : r.costCentre ? centreName(r.costCentre) : t('proc.alloc.stock')} ${f.number(r.received)}/${f.number(r.qty)}`
          )
          .join(' · ')
      : '—';
  const supplier = supplierById(po.supplierId);
  // Every goods receipt against the order (a delivery notification names its receipt).
  const grns = (receipts.data ?? []).filter((g) => g.poId === po.id);
  const ordered = po.lines.reduce((s, l) => s + l.qty, 0);
  const received = po.lines.reduce((s, l) => s + l.received, 0);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      size="xl"
      title={`${po.code} · ${f.l(supplier?.name)}`}
      subtitle={
        <span className="inline-flex flex-wrap gap-1.5">
          <StatusBadge status={po.status} />
          <StatusBadge status={po.delivery} />
        </span>
      }
      fields={[
        { label: t('proc.sup.name'), value: f.l(supplier?.name) },
        { label: t('projects.col.code'), value: po.projectId ? codeOf(po.projectId) : t('opsForms.pr.stock') },
        { label: t('proc.po.total'), value: f.money(po.total) },
        { label: t('proc.sup.terms'), value: f.l(po.paymentTerms) },
        { label: t('recProc.created'), value: f.date(po.createdAt) },
        { label: t('proc.po.eta'), value: f.date(po.eta) },
        { label: t('proc.del.received'), value: `${f.number(received)} / ${f.number(ordered)}` },
        ...(grns.length
          ? [
              {
                label: t('store.in.code'),
                value: <span className="font-mono text-xs">{grns.map((g) => g.code).join(', ')}</span>
              }
            ]
          : []),
        { label: t('proc.mat.approval'), value: <StatusBadge status={po.materialApproval} /> },
        {
          label: t('recProc.awardedBy'),
          value: po.requestedBy ? f.l(employeeById(po.requestedBy)?.name) : '—'
        },
        ...(po.route
          ? [
              { label: t('proc.direct.route'), value: t(`proc.direct.routes.${po.route}`) },
              { label: t('proc.direct.reason'), value: po.routeReason ?? '', full: true }
            ]
          : []),
        ...(po.freight ? [{ label: t('proc.rfq.record.freight'), value: f.money(po.freight) }] : []),
        ...(po.discount ? [{ label: t('proc.rfq.record.discount'), value: f.money(po.discount) }] : []),
        { label: t('proc.directToSite'), value: po.directToSite ? t('opsForms.yes') : t('opsForms.no') }
      ]}
      links={[
        ...projectLink(t, po.projectId, codeOf(po.projectId)),
        ...(supplier ? [{ label: f.l(supplier.name), to: `/procurement/suppliers?open=${supplier.id}` }] : []),
        ...(po.prId ? [{ label: t('chain.pr'), to: `/procurement/requests?open=${po.prId}` }] : []),
        ...(po.rfqId ? [{ label: t('chain.rfq'), to: `/procurement/rfqs?open=${po.rfqId}` }] : []),
        ...(po.mrId ? [{ label: t('chain.mr'), to: `/technical/material-requests?open=${po.mrId}` }] : [])
      ]}
      actions={actions}
    >
      {po.status === 'cancelled' && po.cancelReason && (
        <p role="status" className={note}>
          {t('opsForms.po.cancelledBecause', { reason: po.cancelReason })}
        </p>
      )}
      {po.shortClose && (
        <p role="status" className={note}>
          {t('finForms.closeShort.because', {
            reason: po.shortClose.reason,
            before: f.money(po.shortClose.previousTotal),
            after: f.money(po.total)
          })}
        </p>
      )}
      <LinesTable
        head={[
          t('materials.col.name'),
          t('materials.col.model'),
          t('boq.col.qty'),
          t('proc.del.received'),
          t('proc.po.unit'),
          t('common.total'),
          t('proc.alloc.split')
        ]}
        rows={po.lines.map((l) => [
          f.l(l.name),
          <span key="model" className="font-mono text-xs">
            {l.model}
          </span>,
          f.number(l.qty),
          f.number(l.received),
          f.money(l.unitPrice),
          f.money(l.qty * l.unitPrice),
          <span key="split" className="text-xs">
            {shares(l)}
          </span>
        ])}
      />
      {po.mrId && <OperationsChain mrId={po.mrId} />}
      {children}
    </RecordDetails>
  );
}

/** A purchase request: who asked, for what project, its value and the material lines behind it. */
export function PurchaseRequestDetails({
  pr,
  open,
  onClose,
  actions
}: {
  pr: PurchaseRequest | undefined;
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const materialRequests = useMaterialRequestList();
  const rfqs = useRfqs();
  const orders = usePurchaseOrders();
  const centreName = useListLabel('costCentres');
  if (!pr) return <MissingRecord open={open} onClose={onClose} />;
  const mr = materialRequests.find((m) => m.id === pr.mrId);
  const rfq = rfqs.data?.find((r) => r.prId === pr.id);
  const po = orders.data?.find((o) => o.prId === pr.id && o.status !== 'rejected');
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      size="xl"
      title={`${pr.code} · ${pr.projectId ? codeOf(pr.projectId) : t('opsForms.pr.stock')}`}
      subtitle={<StatusBadge status={pr.status} />}
      fields={[
        { label: t('projects.col.code'), value: pr.projectId ? codeOf(pr.projectId) : t('opsForms.pr.stock') },
        {
          label: t('proc.pr.source'),
          value: pr.reason ? t('opsForms.pr.manual') : mr ? mr.code : t('opsForms.pr.minStock')
        },
        { label: t('proc.pr.value'), value: f.money(pr.value) },
        { label: t('proc.pr.created'), value: f.date(pr.createdAt) },
        {
          label: t('opsForms.pr.requestedBy'),
          value: pr.requestedBy ? f.l(employeeById(pr.requestedBy)?.name) : t('opsForms.pr.minStock')
        },
        { label: t('tech.mr.neededBy'), value: pr.neededBy ? f.date(pr.neededBy) : '—' },
        ...(pr.decidedBy ? [{ label: t('recProc.decidedBy'), value: f.l(employeeById(pr.decidedBy)?.name) }] : []),
        ...(pr.purpose ? [{ label: t('proc.pr.purpose'), value: t(`proc.pr.purposes.${pr.purpose}`) }] : []),
        ...(pr.costCentres?.length
          ? [
              {
                label: t('proc.pr.costCentres'),
                value: pr.costCentres.map((c) => `${centreName(c.id)} ${f.percent(c.percent)}`).join(' · ')
              }
            ]
          : []),
        ...(pr.reason ? [{ label: t('opsForms.pr.reason'), value: pr.reason, full: true }] : []),
        ...(pr.comment
          ? [
              {
                label: t('recProc.comment'),
                value: pr.comment === 'covered-from-stock' ? t('proc.pr.coveredFromStock') : pr.comment,
                full: true
              }
            ]
          : [])
      ]}
      links={[
        ...projectLink(t, pr.projectId, codeOf(pr.projectId)),
        ...(pr.mrId ? [{ label: t('chain.mr'), to: `/technical/material-requests?open=${pr.mrId}` }] : []),
        ...(rfq ? [{ label: `${t('chain.rfq')} ${rfq.code}`, to: `/procurement/rfqs?open=${rfq.id}` }] : []),
        ...(po ? [{ label: `${t('chain.po')} ${po.code}`, to: `/procurement/orders?open=${po.id}` }] : [])
      ]}
      actions={actions}
    >
      {mr && mr.lines.length > 0 && (
        <LinesTable
          head={[t('materials.col.name'), t('materials.col.model'), t('boq.col.qty')]}
          rows={mr.lines.map((l) => [
            f.l(l.name),
            <span key="model" className="font-mono text-xs">
              {l.model}
            </span>,
            f.number(l.qty)
          ])}
        />
      )}
      {pr.mrId && <OperationsChain mrId={pr.mrId} />}
    </RecordDetails>
  );
}

/** An RFQ: the suppliers asked, the replies, who won it; the comparison is passed in as children. */
export function RfqDetails({
  rfq,
  open,
  onClose,
  actions,
  children
}: {
  rfq: Rfq | undefined;
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const supplierById = useSupplierById();
  const orders = usePurchaseOrders();
  if (!rfq) return <MissingRecord open={open} onClose={onClose} />;
  const won = (orders.data ?? []).filter(
    (o) => o.rfqId === rfq.id && o.status !== 'rejected' && o.status !== 'cancelled'
  );
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      size="xl"
      title={`${rfq.code} · ${t('proc.cmp.title')}`}
      subtitle={<StatusBadge status={rfq.status} />}
      fields={[
        { label: t('projects.col.code'), value: rfq.projectId ? codeOf(rfq.projectId) : t('opsForms.pr.stock') },
        { label: t('recProc.created'), value: f.date(rfq.createdAt) },
        { label: t('proc.rfq.due'), value: f.date(rfq.dueDate) },
        { label: t('proc.rfq.quotes'), value: `${f.number(rfq.quotes.length)} / ${f.number(rfq.supplierIds.length)}` },
        {
          label: t('proc.rfq.suppliers'),
          value: rfq.supplierIds.map((id) => f.l(supplierById(id)?.name)).join(' · '),
          full: true
        },
        {
          label: t('proc.rfq.awarded'),
          value: rfq.awardedTo
            ? f.l(supplierById(rfq.awardedTo)?.name)
            : won.length
              ? won.map((o) => f.l(supplierById(o.supplierId)?.name)).join(' · ')
              : '—'
        }
      ]}
      links={[
        ...projectLink(t, rfq.projectId, codeOf(rfq.projectId)),
        ...(rfq.prId ? [{ label: t('chain.pr'), to: `/procurement/requests?open=${rfq.prId}` }] : []),
        ...won.map((po) => ({ label: `${t('chain.po')} ${po.code}`, to: `/procurement/orders?open=${po.id}` }))
      ]}
      actions={actions}
    >
      {children}
      {rfq.mrId && <OperationsChain mrId={rfq.mrId} />}
    </RecordDetails>
  );
}

/** A supplier: contact, terms, categories and the orders placed with them. */
export function SupplierDetails({
  supplier,
  orders,
  open,
  onClose,
  actions
}: {
  supplier: Supplier | undefined;
  orders: PurchaseOrder[];
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  if (!supplier) return <MissingRecord open={open} onClose={onClose} />;
  const history = orders.filter((o) => o.supplierId === supplier.id);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${supplier.code} · ${f.l(supplier.name)}`}
      subtitle={<StatusBadge status={supplier.status} />}
      fields={[
        { label: t('proc.sup.contact'), value: f.l(supplier.contact) },
        {
          label: t('partners.col.phone'),
          value: (
            <span dir="ltr" className="text-start">
              {supplier.phone}
            </span>
          )
        },
        { label: t('lead.email'), value: supplier.email },
        { label: t('proc.sup.country'), value: t(`proc.sup.c.${supplier.country}`) },
        { label: t('proc.sup.kind'), value: t(`proc.sup.kinds.${supplier.kind ?? 'both'}`) },
        { label: t('proc.sup.trn'), value: supplier.trn ?? '—' },
        { label: t('proc.sup.rating'), value: `★ ${f.number(supplier.rating)}` },
        { label: t('proc.sup.lead'), value: t('proc.sup.days', { n: f.number(supplier.leadDays) }) },
        { label: t('proc.sup.terms'), value: f.l(supplier.paymentTerms) },
        { label: t('proc.cmp.warranty'), value: t('proc.cmp.months', { n: f.number(supplier.warrantyMonths) }) },
        {
          label: t('proc.sup.categories'),
          value: supplier.categories.map((c) => f.l(systemById[c].label)).join(' · '),
          full: true
        }
      ]}
      links={[
        { label: t('proc.po.title'), to: `/procurement/orders?supplier=${supplier.id}` },
        { label: t('recProc.delays'), to: `/procurement/supplier-delays?supplier=${supplier.id}` }
      ]}
      actions={actions}
    >
      <SupplierApprovalPanel supplier={supplier} />
      <SupplierRatingBasis supplier={supplier} />
      <SupplierBankPanel supplier={supplier} />
      <SupplierAccountsPanel supplier={supplier} />
      <SupplierDocumentsPanel supplier={supplier} />
      <SupplierChanges supplier={supplier} />
      <SupplierPriceListPanel supplier={supplier} />
      <SupplierPrices supplier={supplier} orders={orders} />
      <div>
        <p className="mb-2 text-xs text-fg-subtle">{t('proc.sup.history')}</p>
        {history.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">{t('proc.sup.noHistory')}</p>
        ) : (
          <LinesTable
            head={[t('proc.po.code'), t('projects.col.code'), t('proc.po.delivery'), t('proc.po.total')]}
            rows={history.map((o) => [
              <Link
                key="po"
                to="/procurement/orders"
                search={{ po: o.id }}
                onClick={onClose}
                className="font-mono text-xs text-accent hover:underline"
              >
                {o.code}
              </Link>,
              o.projectId ? codeOf(o.projectId) : '—',
              <StatusBadge key="delivery" status={o.delivery} />,
              f.money(o.total, { compact: true })
            ])}
          />
        )}
      </div>
    </RecordDetails>
  );
}

/** A small read-only table for line items inside a details dialog. */
export function LinesTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-[13px]">
        <thead className="bg-surface-2/60 text-xs text-fg-subtle">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-t border-line">
              {cells.map((c, i) => (
                <td key={i} className="whitespace-nowrap px-3 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
