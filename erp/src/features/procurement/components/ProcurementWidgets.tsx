import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BoxesIcon, ScrollTextIcon, ShoppingCartIcon, TriangleAlertIcon, TruckIcon } from 'lucide-react';
import { useFormat } from '../../../lib/format';
import { isLowStock, stockValue, totalStock } from '../../../utils/stock';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatCard } from '../../../components/ui/StatCard';
import { useInventory, usePurchaseOrders, usePurchaseRequests } from '../../operations/api';
import { currentTime } from '../../../lib/dates';

/** Pending PRs and POs, low stock, deliveries this week and inventory value. */
export function ProcurementWidgets() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const prs = usePurchaseRequests();
  const pos = usePurchaseOrders();
  const stock = useInventory();
  const loading = prs.isLoading || pos.isLoading || stock.isLoading;

  if (prs.isError || pos.isError || stock.isError) {
    return (
      <Card>
        <ErrorState
          onRetry={() => {
            void prs.refetch();
            void pos.refetch();
            void stock.refetch();
          }}
        />
      </Card>
    );
  }
  if (loading)
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[92px] rounded-xl" />
        ))}
      </div>
    );

  const week = currentTime() + 7 * 86_400_000;
  const low = (stock.data ?? []).filter(isLowStock);
  const due = (pos.data ?? []).filter(
    (o) => o.status === 'approved' && o.delivery !== 'delivered' && new Date(o.eta).getTime() <= week
  );
  const value = (stock.data ?? []).reduce((s, i) => s + stockValue(i), 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label={t('opsDash.pendingPr')}
          value={f.number((prs.data ?? []).filter((r) => r.status === 'pending').length)}
          icon={ShoppingCartIcon}
          onClick={() => navigate({ to: '/procurement/requests', search: { status: 'pending' } })}
        />
        <StatCard
          label={t('opsDash.pendingPo')}
          value={f.number((pos.data ?? []).filter((r) => r.status === 'pendingApproval').length)}
          icon={ScrollTextIcon}
          onClick={() => navigate({ to: '/procurement/orders', search: { status: 'pendingApproval' } })}
        />
        <StatCard
          label={t('opsDash.lowStock')}
          value={f.number(low.length)}
          icon={TriangleAlertIcon}
          onClick={() => navigate({ to: '/store/alerts' })}
        />
        <StatCard
          label={t('opsDash.deliveriesWeek')}
          value={f.number(due.length)}
          icon={TruckIcon}
          onClick={() => navigate({ to: '/procurement/deliveries' })}
        />
        <StatCard
          label={t('opsDash.inventoryValue')}
          value={f.money(value, { compact: true })}
          icon={BoxesIcon}
          onClick={() => navigate({ to: '/store/reports' })}
        />
      </div>
      {low.length > 0 && (
        <Card>
          <CardHeader title={t('opsDash.lowStockList')} />
          <ul className="grid gap-x-8 px-5 pb-3 text-[13px] md:grid-cols-2">
            {low.slice(0, 6).map((i) => (
              <li key={i.id} className="border-b border-line">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 py-2 text-start hover:bg-surface-2/60"
                  onClick={() => void navigate({ href: `/store/alerts?open=${i.id}` })}
                >
                  <span className="min-w-0 truncate">
                    {i.brand} <span className="font-mono text-xs text-fg-subtle">{i.model}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-warning">
                    {f.number(totalStock(i))} / {f.number(i.minStock)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
