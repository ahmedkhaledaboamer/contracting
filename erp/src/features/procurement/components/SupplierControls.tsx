import { useState } from 'react';
import { CheckIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { PurchaseOrder, Supplier } from '../../../types/operations';
import { procurementRepository } from '../repository';
import { supplierBankDecisionSchema } from '../schemas';
import { lastPrices } from '../spend';
import { PROCUREMENT_APPROVERS } from '../approval';
import { SUPPLIER_TECHNICAL_APPROVERS } from '../supplierBank';
import { LinesTable } from './ProcurementDetails';

/** PRE-04: a new supplier waits for the Procurement Manager or management, never whoever added it. */
export function SupplierApprovalPanel({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const decide = useCommand(procurementRepository.decideSupplier);
  const [refusing, setRefusing] = useState(false);
  const { approval } = supplier;
  if (supplier.status !== 'pending')
    return approval ? (
      <p className="text-xs text-fg-subtle">
        {t(approval.approved ? 'proc.sup.approvedBy' : 'proc.sup.refusedBy', {
          name: f.l(employeeById(approval.by)?.name),
          date: f.date(approval.at)
        })}
        {approval.note ? ` · ${approval.note}` : ''}
      </p>
    ) : null;
  // PRE-04: Pre-sales approves a material or equipment supplier technically first, then Purchasing.
  const material = (supplier.kind ?? 'both') !== 'service';
  const technical = supplier.technicalApproval;
  const buyer = PROCUREMENT_APPROVERS.includes(role);
  const blocked = !mayCall(role, 'procurement', 'decideSupplier', false)
    ? t('common.noPermission')
    : supplier.addedBy === user.id
      ? t('proc.sup.err.own')
      : material && !technical && !SUPPLIER_TECHNICAL_APPROVERS.includes(role)
        ? t('proc.sup.err.technicalFirst')
        : !buyer && (!material || technical)
          ? t('common.noPermission')
          : undefined;
  const run = (approve: boolean, note?: string) =>
    decide.mutate(
      { id: supplier.id, approve, note },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          setRefusing(false);
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/50 bg-warning-soft p-3">
      <Badge tone="warning" dot>
        {t('proc.sup.waiting')}
      </Badge>
      <span className="min-w-0 flex-1 text-xs text-fg-muted">
        {t('proc.sup.waitingHint')}
        {material && (
          <span className="block">
            {technical
              ? t('proc.sup.technical.by', { name: f.l(employeeById(technical.by)?.name), date: f.date(technical.at) })
              : t('proc.sup.technical.waiting')}
          </span>
        )}
      </span>
      <Button
        size="xs"
        variant="primary"
        icon={<CheckIcon />}
        loading={decide.isPending}
        disabledReason={blocked}
        onClick={() => run(true)}
      >
        {t('approvals.approve')}
      </Button>
      <Button size="xs" variant="ghost" icon={<XIcon />} disabledReason={blocked} onClick={() => setRefusing(true)}>
        {t('approvals.reject')}
      </Button>
      <FormDialog
        size="sm"
        schema={supplierBankDecisionSchema}
        serverError={decide.error}
        open={refusing}
        onClose={() => setRefusing(false)}
        title={t('approvals.reject')}
        description={supplier.code}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[{ name: 'note', label: t('stk.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={({ note }) => run(false, note)}
      />
    </div>
  );
}

const shown = (v: unknown): string =>
  v === null || v === undefined || v === ''
    ? '—'
    : typeof v === 'object'
      ? Object.values(v)
          .filter((x, i, all) => all.indexOf(x) === i)
          .join(' · ')
      : String(v);

/** What was changed on a supplier, newest first. */
export function SupplierChanges({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  if (!supplier.history?.length) return null;
  return (
    <details className="text-[13px]">
      <summary className="cursor-pointer text-xs text-fg-subtle">{t('proc.sup.changes')}</summary>
      <ul className="mt-2 space-y-2">
        {supplier.history.map((h) => (
          <li key={h.at} className="rounded-lg border border-line px-3 py-2">
            <p className="text-xs text-fg-subtle">
              {f.l(employeeById(h.by)?.name) || '—'} · {f.date(h.at)}
            </p>
            {Object.entries(h.changes).map(([field, [before, after]]) => (
              <p key={field}>
                {t(`proc.sup.field.${field}`)}: {shown(before)} {f.isRtl ? '←' : '→'} {shown(after)}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The last price of each model bought from a supplier, beside the one before it. */
export function SupplierPrices({ supplier, orders }: { supplier: Supplier; orders: PurchaseOrder[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const rows = lastPrices(orders.filter((o) => o.supplierId === supplier.id));
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="mb-2 text-xs text-fg-subtle">{t('proc.sup.prices')}</p>
      <LinesTable
        head={[t('materials.col.model'), t('proc.sup.lastPrice'), t('proc.sup.beforePrice'), t('recProc.created')]}
        rows={rows.map((r) => [
          <span key="m" className="font-mono text-xs">
            {r.model}
          </span>,
          f.money(r.price),
          r.before === undefined ? '—' : f.money(r.before),
          f.date(r.date)
        ])}
      />
    </div>
  );
}
