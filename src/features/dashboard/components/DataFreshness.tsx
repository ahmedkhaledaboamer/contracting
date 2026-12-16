import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClockIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

/** Figures older than this are flagged as stale (DASH-10). */
export const STALE_AFTER_MS = 15 * 60_000;

/**
 * DASH-10 data freshness: when the figures were built (business time, Asia/Dubai), a warning once they are older than
 * 15 minutes, and what is still waiting and so not counted yet (draft invoices, unverified receipts, credit notes).
 */
export function DataFreshness({
  data,
  updatedAt,
  onRefresh,
  refreshing
}: {
  data: DashboardData;
  updatedAt: number;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const stale = now - updatedAt > STALE_AFTER_MS;
  const w = data.freshness;
  const waiting = [
    w.pendingInvoices && t('dashboard.fresh.pendingInvoices', { n: f.number(w.pendingInvoices) }),
    w.unverifiedReceipts && t('dashboard.fresh.unverifiedReceipts', { n: f.number(w.unverifiedReceipts) }),
    w.pendingCreditNotes && t('dashboard.fresh.pendingCreditNotes', { n: f.number(w.pendingCreditNotes) })
  ].filter(Boolean);
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-xs ${stale ? 'border-warning/50 bg-warning/10' : 'border-line bg-surface'}`}
    >
      <span className="flex items-center gap-1.5 text-fg-muted">
        <ClockIcon className="size-3.5" />
        {t('dashboard.fresh.updated', {
          time: new Intl.DateTimeFormat(f.isRtl ? 'ar-AE' : 'en-AE', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Dubai'
          }).format(new Date(data.freshness.generatedAt))
        })}
      </span>
      {stale && (
        <span className="flex items-center gap-1 font-medium text-warning">
          <TriangleAlertIcon className="size-3.5" />
          {t('dashboard.fresh.stale')}
        </span>
      )}
      {waiting.length > 0 && (
        <span className="text-fg-subtle">{t('dashboard.fresh.notCounted', { list: waiting.join(' · ') })}</span>
      )}
      <Button
        size="xs"
        variant="ghost"
        icon={<RefreshCwIcon />}
        loading={refreshing}
        onClick={onRefresh}
        className="ms-auto"
      >
        {t('dashboard.fresh.refresh')}
      </Button>
    </div>
  );
}
