import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { PurchaseOrder, WarehouseId } from '../../../types/operations';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useOnChange } from '../../../hooks/useOnChange';
import { usePermission } from '../../../hooks/usePermission';
import { useInventoryList, useWarehouseById, useWarehouseList } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { storeRepository } from '../../store/repository';
import { serialList } from '../../store/schemas';
import { useSupplierReturns } from '../../operations/api';
import { procurementDecisionBlocker } from '../approval';
import { procurementRepository } from '../repository';
import { closeShortSchema, supplierReturnSchema } from '../schemas';

/**
 * Received goods going back to the supplier: quantity per line, the warehouse they leave and the reason. Stock moves
 * only when the Procurement Manager approves; a debit note then lowers the supplier bill.
 */
export function SupplierReturnDialog({ po, onClose }: { po: PurchaseOrder | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const warehouses = useWarehouseList();
  // Loaded only while a return is being raised: the order list is also open to roles that cannot read stock.
  const items = useInventoryList(po !== null);
  const request = useCommand(storeRepository.requestSupplierReturn);
  const [warehouseId, setWarehouseId] = useState<WarehouseId>('');
  const warehouse = warehouseId || (warehouses[0]?.id ?? '');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [serials, setSerials] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  useOnChange(po, (next) => {
    if (!next) return;
    setQty(Object.fromEntries(next.lines.map((l) => [l.id, 0])));
    setSerials({});
    setReason('');
    setError(undefined);
  });

  // What still waits for Technical goes back from quarantine, the rest from stock.
  const stockOf = (model: string) => {
    const item = items.find((i) => i.model.toLowerCase() === model.toLowerCase());
    return (po?.materialApproval === 'approved' ? item?.stock[warehouse] : item?.quarantine?.[warehouse]) ?? 0;
  };

  const submit = () => {
    if (!po) return;
    const lines = Object.entries(qty).map(([lineId, n]) => ({ lineId, qty: n }));
    const parsed = supplierReturnSchema.safeParse({ reason, lines });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    request.mutate(
      {
        poId: po.id,
        warehouseId: warehouse,
        reason: parsed.data.reason,
        lines: parsed.data.lines
          .filter((l) => l.qty > 0)
          .map((l) => (serials[l.lineId] ? { ...l, serials: serialList(serials[l.lineId]) } : l))
      },
      {
        onSuccess: (r) => {
          toast.success(t('finForms.supplierReturn.sent', { code: r.code }));
          onClose();
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  };

  return (
    <Dialog
      open={po !== null}
      onClose={onClose}
      size="lg"
      title={t('finForms.supplierReturn.title', { code: po?.code ?? '' })}
      description={t('finForms.supplierReturn.hint')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" loading={request.isPending} onClick={submit}>
            {t('finForms.supplierReturn.submit')}
          </Button>
        </>
      }
    >
      {po && (
        <div className="space-y-4">
          <Field label={t('store.warehouse')} htmlFor="srn-wh">
            <Select id="srn-wh" value={warehouse} onChange={(e) => setWarehouseId(e.target.value as WarehouseId)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {f.l(w.name)}
                </option>
              ))}
            </Select>
          </Field>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[13px]">
            {po.lines.map((l) => {
              const max = Math.min(l.received, stockOf(l.model));
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate">
                    {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                  </span>
                  <span className="text-xs tabular-nums text-fg-subtle">
                    {t('finForms.supplierReturn.available', {
                      received: f.number(l.received),
                      stock: f.number(stockOf(l.model))
                    })}
                  </span>
                  <QuantityInput
                    bare
                    min={0}
                    max={max}
                    step={1}
                    aria-label={t('finForms.supplierReturn.qty', { model: l.model })}
                    value={String(qty[l.id] ?? 0)}
                    disabled={max === 0}
                    onChange={(value) => {
                      const n = Number(value);
                      if (Number.isInteger(n) && n >= 0 && n <= max) setQty((s) => ({ ...s, [l.id]: n }));
                    }}
                    className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent disabled:opacity-50"
                  />
                  {(qty[l.id] ?? 0) > 0 &&
                    items.find((i) => i.model.toLowerCase() === l.model.toLowerCase())?.serialized && (
                      <Textarea
                        rows={2}
                        className="w-full font-mono text-xs"
                        aria-label={t('store.serials')}
                        placeholder={t('stk.serials.returnHint')}
                        value={serials[l.id] ?? ''}
                        onChange={(e) => setSerials((s) => ({ ...s, [l.id]: e.target.value }))}
                      />
                    )}
                </li>
              );
            })}
          </ul>
          <Field label={t('finForms.supplierReturn.reason')} htmlFor="srn-reason" required>
            <Textarea id="srn-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {t(error.split('|')[0], { n: error.split('|')[1] })}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}

/** Closes a partly delivered order: the quantity not received is cancelled with the supplier. */
export function CloseShortDialog({ po, onClose }: { po: PurchaseOrder | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const close = useCommand(procurementRepository.closePurchaseOrderShort);
  const open = useMemo(() => (po?.lines ?? []).filter((l) => l.received < l.qty), [po]);
  return (
    <FormDialog
      key={po?.id ?? 'none'}
      schema={closeShortSchema}
      serverError={close.error}
      open={po !== null}
      onClose={onClose}
      title={t('finForms.closeShort.title', { code: po?.code ?? '' })}
      description={t('finForms.closeShort.hint', {
        lines: open.map((l) => `${l.model} × ${f.number(l.qty - l.received)}`).join(f.isRtl ? '، ' : ', ')
      })}
      submitLabel={t('finForms.closeShort.submit')}
      submitTone="danger"
      busy={close.isPending}
      fields={[
        { name: 'reason', label: t('finForms.closeShort.reason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={(v) =>
        po &&
        close.mutate(
          { id: po.id, reason: v.reason },
          {
            onSuccess: (o) => {
              toast.success(t('finForms.closeShort.done', { code: o.code, total: f.money(o.total) }));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** Returns to suppliers waiting for the Procurement Manager; never decided by the person who raised them. */
export function SupplierReturnApprovals({ onOpen }: { onOpen?: (id: string) => void } = {}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const warehouseById = useWarehouseById();
  const { data } = useSupplierReturns();
  const decide = useCommand(storeRepository.decideSupplierReturn);
  const pending = (data ?? []).filter((r) => r.status === 'pending');
  if (pending.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title={t('finForms.supplierReturn.pendingTitle')}
        subtitle={t('finForms.supplierReturn.pendingSub')}
      />
      <ul className="divide-y divide-line text-[13px]">
        {pending.map((r) => {
          const blocked = procurementDecisionBlocker(role, user.id, r.requestedBy);
          const run = (approve: boolean) =>
            decide.mutate(
              { id: r.id, approve },
              {
                onSuccess: (done) =>
                  toast.success(
                    approve
                      ? done.debitNoteCode
                        ? t('finForms.supplierReturn.approvedNote', {
                            code: done.code,
                            note: done.debitNoteCode,
                            bill: done.billCode ?? ''
                          })
                        : t('finForms.supplierReturn.approved', { code: done.code })
                      : t('finForms.supplierReturn.rejected', { code: done.code })
                  ),
                onError: (e) => toast.error(errorText(t, e))
              }
            );
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              {onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="font-mono text-xs text-accent hover:underline"
                >
                  {r.code}
                </button>
              ) : (
                <span className="font-mono text-xs">{r.code}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {r.poCode} · {f.l(warehouseById(r.warehouseId)?.name)} ·{' '}
                  {r.lines.map((l) => `${l.model} × ${f.number(l.qty)}`).join(', ')}
                </span>
                <span className="block text-xs text-fg-subtle">
                  {f.money(r.value)} · {r.reason}
                </span>
              </span>
              {blocked ? (
                <span className="text-xs text-fg-subtle">
                  {t(blocked === 'proc.rules.ownRequest' ? 'proc.rules.ownRequestHint' : 'opsForms.count.awaiting')}
                </span>
              ) : (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    loading={decide.pendingInputs.some((v) => v.id === r.id && v.approve)}
                    onClick={() => run(true)}
                  >
                    {t('approvals.approve')}
                  </Button>
                  <Button size="xs" variant="ghost" disabled={decide.isPending} onClick={() => run(false)}>
                    {t('approvals.reject')}
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
