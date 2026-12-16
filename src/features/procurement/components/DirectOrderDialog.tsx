import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { PurchaseRequest, PurchaseRoute } from '../../../types/operations';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { useMaterialRequestList, useSettings, useSupplierList } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { shortageLines } from '../quotes';
import { procurementRepository } from '../repository';

/** PRC-02: buys a request without an RFQ, with the reason: a small direct purchase, or an emergency. */
export function DirectOrderDialog({ pr, onClose }: { pr: PurchaseRequest; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const suppliers = useSupplierList().filter((s) => s.status === 'active');
  const mr = useMaterialRequestList().find((m) => m.id === pr.mrId);
  const limit = useSettings().automation.directPurchaseLimit;
  const order = useCommand(procurementRepository.orderDirect);
  const lines = mr ? shortageLines(mr) : [];
  const [route, setRoute] = useState<PurchaseRoute>(pr.status === 'approved' && limit > 0 ? 'direct' : 'emergency');
  const [supplierId, setSupplierId] = useState('');
  const [leadDays, setLeadDays] = useState('1');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [freight, setFreight] = useState('');
  const [advance, setAdvance] = useState('');
  const [reason, setReason] = useState('');
  const total = lines.reduce((s, l) => s + l.qty * (Number(prices[l.id]) || 0), 0) + (Number(freight) || 0);
  const missing = !supplierId
    ? t('proc.rules.noSuppliers')
    : lines.length === 0 || lines.some((l) => !(Number(prices[l.id]) > 0))
      ? t('proc.direct.err.prices')
      : Number(advance) > 100
        ? t('proc.direct.err.advance')
        : reason.trim().length < 3
          ? t('proc.direct.err.reason')
          : route === 'direct' && total > limit
            ? t('proc.direct.err.limit')
            : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('proc.direct.title', { code: pr.code })}
      description={t(route === 'direct' ? 'proc.direct.hint' : 'proc.direct.emergencyHint', { limit: f.money(limit) })}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={order.isPending}
          disabledReason={missing}
          onClick={() =>
            order.mutate(
              {
                id: pr.id,
                route,
                supplierId,
                leadDays: Number(leadDays) || 0,
                reason,
                freight: Number(freight) || 0,
                ...(Number(advance) > 0 ? { advancePercent: Number(advance) } : {}),
                lines: lines.map((l) => ({ lineId: l.id, unitPrice: Number(prices[l.id]) }))
              },
              {
                onSuccess: (po) => {
                  toast.success(t('proc.cmp.awardedToast', { code: po.code }), {
                    description: t('proc.cmp.awardedBody')
                  });
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('proc.direct.submit')}
        </Button>
      }
    >
      <div className="grid gap-4 text-[13px] sm:grid-cols-2">
        <Field label={t('proc.direct.route')} htmlFor="do-route" required>
          <Select id="do-route" value={route} onChange={(e) => setRoute(e.target.value as PurchaseRoute)}>
            {pr.status === 'approved' && limit > 0 && <option value="direct">{t('proc.direct.routes.direct')}</option>}
            <option value="emergency">{t('proc.direct.routes.emergency')}</option>
          </Select>
        </Field>
        <Field label={t('proc.sup.name')} htmlFor="do-supplier" required>
          <Select
            id="do-supplier"
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              const s = suppliers.find((x) => x.id === e.target.value);
              if (s && route === 'direct') setLeadDays(String(s.leadDays));
            }}
          >
            <option value="">—</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {f.l(s.name)}
              </option>
            ))}
          </Select>
        </Field>
        <ul className="divide-y divide-line rounded-lg border border-line sm:col-span-2">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span> × {f.number(l.qty)}
              </span>
              <AmountInput
                className="w-36"
                aria-label={t('proc.direct.priceOf', { item: l.model })}
                placeholder={t('proc.po.unit')}
                value={prices[l.id] ?? ''}
                onChange={(v) => setPrices((all) => ({ ...all, [l.id]: v }))}
              />
            </li>
          ))}
        </ul>
        <Field label={t('proc.rfq.record.freight')} htmlFor="do-freight">
          <AmountInput id="do-freight" value={freight} onChange={setFreight} />
        </Field>
        <Field label={t('proc.direct.advance')} htmlFor="do-advance" hint={t('proc.direct.advanceHint')}>
          <QuantityInput id="do-advance" min={0} max={100} value={advance} onChange={setAdvance} />
        </Field>
        <Field label={t('proc.rfq.record.lead')} htmlFor="do-lead">
          <QuantityInput id="do-lead" min={0} max={365} value={leadDays} onChange={setLeadDays} />
        </Field>
        <Field label={t('proc.direct.reason')} htmlFor="do-reason" required className="sm:col-span-2">
          <Textarea id="do-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <p className="font-medium tabular-nums sm:col-span-2">
          {t('common.total')}: {f.money(total)}
        </p>
      </div>
    </Dialog>
  );
}
