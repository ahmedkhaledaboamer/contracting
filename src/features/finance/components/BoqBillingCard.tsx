import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { cn } from '../../../lib/cn';
import { useBoqBilling } from '../../backoffice/api';

/** FIN-03-EXT-01: each BOQ line of a project, as signed and after change orders, billed and left to bill. */
export function BoqBillingCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const allowed = mayCall(role, 'finance', 'boqBillingStatus', true);
  const status = useBoqBilling(allowed ? projectId : undefined);
  if (!allowed) return null;
  const rows = status.data ?? [];
  const head = [
    t('finance.inv.boqBilling.line'),
    t('finance.inv.boqBilling.contractQty'),
    t('finance.inv.boqBilling.changeQty'),
    t('finance.inv.boqBilling.approvedQty'),
    t('finance.inv.boqBilling.unitRate'),
    t('finance.inv.boqBilling.contractAmount'),
    t('finance.inv.boqBilling.billed'),
    t('finance.inv.boqBilling.remaining')
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader title={t('finance.inv.boqBilling.title')} subtitle={t('finance.inv.boqBilling.hint')} />
      {rows.length === 0 ? (
        <p className="px-5 pb-4 text-[13px] text-fg-subtle">{t('finance.inv.boqBilling.empty')}</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-[13px]" aria-label={t('finance.inv.boqBilling.title')}>
            <thead className="bg-surface-2/40 text-xs text-fg-subtle">
              <tr>
                {head.map((h) => (
                  <th key={h} scope="col" className="px-2 py-1.5 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-2 py-1.5">{f.l(r.name)}</td>
                  <td className="px-2 py-1.5">{f.number(r.contractQty)}</td>
                  <td className={cn('px-2 py-1.5', r.changeQty !== 0 && 'font-medium')}>
                    {r.changeQty > 0 ? '+' : ''}
                    {f.number(r.changeQty)}
                  </td>
                  <td className="px-2 py-1.5">{f.number(r.approvedQty)}</td>
                  <td className="px-2 py-1.5">{f.money(r.unitRate)}</td>
                  <td className="px-2 py-1.5">{f.money(r.contractAmount)}</td>
                  <td className="px-2 py-1.5">
                    {f.number(r.billedQty)} · {f.money(r.billedAmount)}
                  </td>
                  <td className={cn('px-2 py-1.5', r.remainingQty < 0 && 'text-danger')}>
                    {f.number(r.remainingQty)} · {f.money(r.remainingAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
