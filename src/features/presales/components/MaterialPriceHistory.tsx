import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { CatalogPriceChange } from '../../../types/domain';
import { useFormat } from '../../../lib/format';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { presalesRepository } from '../repository';
import { useMaterialPriceHistory } from '../recordsApi';

const statusTone = { applied: 'success', scheduled: 'info', cancelled: 'neutral' } as const;

/**
 * PRE-02: who changed which price of a catalog item, when, from what to what, and the date it applies from. A change
 * dated after today is scheduled until that date and can be cancelled before then.
 */
export function MaterialPriceHistory({ materialId }: { materialId: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const { data, isLoading } = useMaterialPriceHistory(materialId);
  const cancel = useCommand(presalesRepository.cancelMaterialPriceChange);
  const mayCancel = mayCall(role, 'presales', 'cancelMaterialPriceChange', false);

  const shown = (h: CatalogPriceChange, v: number | string | undefined) =>
    v === undefined
      ? t('materials.pricing.notSet')
      : h.field === 'pricingMode'
        ? t(`materials.pricing.mode.${v}`)
        : h.field === 'marginPercent'
          ? `${f.number(Number(v))}%`
          : f.money(Number(v));
  const person = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');

  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (!data?.length) return <p className="text-[13px] text-fg-subtle">{t('materials.history.empty')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="text-xs text-fg-subtle">
          <tr>
            <th className="p-2 text-start">{t('materials.history.field')}</th>
            <th className="p-2 text-start">{t('materials.history.change')}</th>
            <th className="p-2 text-start">{t('materials.history.effective')}</th>
            <th className="p-2 text-start">{t('materials.history.status')}</th>
            <th className="p-2 text-start">{t('materials.history.by')}</th>
            <th className="p-2 text-start">{t('materials.history.at')}</th>
            <th className="p-2 text-start">{t('materials.history.source')}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((h) => {
            const status = h.status ?? 'applied';
            return (
              <tr key={h.id} className="border-t border-line">
                <td className="p-2">{t(`materials.pricing.field.${h.field}`)}</td>
                <td className="p-2">
                  {shown(h, h.oldValue)} → {shown(h, h.newValue)}
                  {h.note && <div className="text-xs text-fg-subtle">{h.note}</div>}
                </td>
                <td className="p-2">{f.date(h.effectiveDate)}</td>
                <td className="p-2">
                  <Badge tone={statusTone[status]}>{t(`materials.history.state.${status}`)}</Badge>
                  {status === 'cancelled' && (
                    <div className="text-xs text-fg-subtle">
                      {t('materials.history.cancelledBy', { name: person(h.cancelledBy) })}
                    </div>
                  )}
                  {status === 'scheduled' && mayCancel && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-1"
                      disabled={cancel.isPending}
                      onClick={() =>
                        cancel.mutate(
                          { id: materialId, changeId: h.id },
                          {
                            onSuccess: () => toast.success(t('materials.history.cancelled')),
                            onError: (e: unknown) => toast.error(errorText(t, e))
                          }
                        )
                      }
                    >
                      {t('materials.history.cancel')}
                    </Button>
                  )}
                </td>
                <td className="p-2">{person(h.by)}</td>
                <td className="p-2">{f.date(h.at)}</td>
                <td className="p-2">{t(`materials.pricing.source.${h.source}`)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
