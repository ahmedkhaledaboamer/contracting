import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BanIcon, PlaneIcon } from 'lucide-react';
import type { LeaveRequest } from '../../../types/backoffice';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useLeave } from '../../backoffice/api';
import { leaveCancelBlocker } from '../leaveCancel';
import { useLeaveTypes } from '../timeUi';
import { LeaveCancelDialog } from './LeaveCancelDialog';

/** The signed-in employee's pending and upcoming leave, which they can cancel themselves. */
export function MyLeaveCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { nameOf: typeName } = useLeaveTypes();
  const { user } = usePermission();
  const { data, isLoading } = useLeave();
  const [cancelling, setCancelling] = useState<LeaveRequest | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const mine = useMemo(
    () =>
      (data ?? [])
        .filter(
          (r) =>
            r.employeeId === user.id &&
            (r.status === 'pending' || (r.status === 'approved' && r.to.slice(0, 10) >= today))
        )
        .sort((a, b) => a.from.localeCompare(b.from)),
    [data, user.id, today]
  );

  return (
    <Card>
      <CardHeader title={t('hr.leave.cancel.myTitle')} subtitle={t('hr.leave.cancel.mySub')} />
      <div className="space-y-2 px-5 pb-5">
        {isLoading ? (
          <Skeleton className="h-14 rounded-xl" />
        ) : mine.length === 0 ? (
          <EmptyState icon={PlaneIcon} title={t('hr.leave.cancel.empty')} className="py-6" />
        ) : (
          mine.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {typeName(r.type)} · {f.number(r.days)} {t('hr.leave.days')}
                </p>
                <p className="text-xs text-fg-subtle">
                  <span className="font-mono">{r.code}</span> · {f.date(r.from)} – {f.date(r.to)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={r.status} />
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<BanIcon />}
                  disabledReason={leaveCancelBlocker(r, today) ? t('hr.leave.cancel.notCancellable') : undefined}
                  onClick={() => setCancelling(r)}
                >
                  {t('hr.leave.cancel.action')}
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      <LeaveCancelDialog request={cancelling} onClose={() => setCancelling(null)} />
    </Card>
  );
}
