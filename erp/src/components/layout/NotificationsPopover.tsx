import { useMemo, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  BanknoteIcon,
  ChartColumnIcon,
  BellIcon,
  CheckCheckIcon,
  ClockIcon,
  PackageIcon,
  TimerIcon,
  UserPlusIcon,
  BellOffIcon,
  type LucideIcon
} from 'lucide-react';
import type { NotificationType } from '../../types/domain';
import {
  notificationLink,
  prioritizeNotifications,
  visibleNotifications,
  waitingDays
} from '../../features/insights/notificationVisibility';
import { usePendingApprovals } from '../../features/workspace/hooks/usePendingApprovals';
import { useAppDispatch, useAppSelector } from '../../store';
import { markAllRead, markRead } from '../../store/notificationsSlice';
import { Popover } from '../ui/Popover';
import { SegmentedControl } from '../ui/SegmentedControl';
import { EmptyState } from '../ui/EmptyState';
import { useFormat } from '../../lib/format';
import { usePermission } from '../../hooks/usePermission';
import { cn } from '../../lib/cn';
import { useCommand } from '../../lib/api/useCommand';
import { insightsRepository } from '../../features/insights/repository';
const typeMeta: Record<
  NotificationType,
  {
    icon: LucideIcon;
    cls: string;
  }
> = {
  report: {
    icon: ChartColumnIcon,
    cls: 'bg-info-soft text-info'
  },
  approval: {
    icon: CheckCheckIcon,
    cls: 'bg-primary-soft text-accent'
  },
  overdue: {
    icon: ClockIcon,
    cls: 'bg-danger-soft text-danger'
  },
  stock: {
    icon: PackageIcon,
    cls: 'bg-warning-soft text-warning'
  },
  payment: {
    icon: BanknoteIcon,
    cls: 'bg-success-soft text-success'
  },
  lead: {
    icon: UserPlusIcon,
    cls: 'bg-info-soft text-info'
  },
  sla: {
    icon: TimerIcon,
    cls: 'bg-danger-soft text-danger'
  }
};
type FilterId = 'all' | 'unread' | 'approval' | 'alerts';
export function NotificationsPopover() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const saveRead = useCommand(insightsRepository.markNotificationsRead);
  const router = useRouter();
  const all = useAppSelector((s) => s.notifications.items);
  const loaded = useAppSelector((s) => s.notifications.loaded);
  const { user, role, canNav } = usePermission();
  // Addressed to this person or a department they work in, and only when their role may open its page.
  // Unread first, then decisions and late items before information (see prioritizeNotifications).
  const items = useMemo(() => prioritizeNotifications(visibleNotifications(all, role, user.id)), [all, role, user.id]);
  // The badge counts unread notifications; what waits for this person's decision is the Approvals count, shown apart.
  const pending = usePendingApprovals();
  // Read once when the bell mounts; aging is in whole days, so it does not need to tick.
  const [nowMs] = useState(Date.now);
  const [filter, setFilter] = useState<FilterId>('all');
  const unread = items.filter((i) => !i.read).length;
  const visible = items.filter((i) => {
    if (filter === 'unread') return !i.read;
    if (filter === 'approval') return i.type === 'approval';
    if (filter === 'alerts') return i.type === 'sla' || i.type === 'overdue' || i.type === 'stock';
    return true;
  });
  return (
    <Popover
      className="w-[min(380px,calc(100vw-24px))] p-0"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={t('notifications.badge', { unread: f.number(unread), pending: f.number(pending) })}
          className="relative flex size-9 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <BellIcon className="size-[18px]" />
          {unread > 0 && (
            // In the corner so the bell stays visible; widens for two digits and stops at 99+.
            <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold tabular-nums text-white ring-2 ring-surface">
              {unread > 99 ? `${f.number(99)}+` : f.number(unread)}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-4 pb-2 pt-3">
            <h2 className="text-sm font-semibold">{t('notifications.title')}</h2>
            <button
              type="button"
              onClick={() => {
                dispatch(markAllRead());
                saveRead.mutate({ all: true });
              }}
              className="text-xs font-medium text-accent hover:underline disabled:opacity-40"
              disabled={unread === 0}
            >
              {t('notifications.markAll')}
            </button>
          </div>
          {pending > 0 && canNav('approvals') && (
            <button
              type="button"
              onClick={() => {
                close();
                void router.navigate({ to: '/approvals' });
              }}
              className="mx-4 mb-2 flex w-[calc(100%-2rem)] items-center justify-between rounded-lg bg-primary-soft px-3 py-2 text-start text-xs font-medium text-accent hover:underline"
            >
              {t('notifications.waitingForYou', { n: f.number(pending) })}
            </button>
          )}
          <div className="px-4 pb-2">
            <SegmentedControl<FilterId>
              ariaLabel={t('notifications.filter')}
              value={filter}
              onChange={setFilter}
              options={[
                {
                  value: 'all',
                  label: t('notifications.all')
                },
                {
                  value: 'unread',
                  label: t('notifications.unread')
                },
                {
                  value: 'approval',
                  label: t('notifications.approvals')
                },
                {
                  value: 'alerts',
                  label: t('notifications.alerts')
                }
              ]}
            />
          </div>
          <ul
            aria-label={t('notifications.title')}
            aria-busy={!loaded}
            className="max-h-[420px] overflow-y-auto border-t border-line"
          >
            {visible.length === 0 ? (
              <EmptyState
                icon={BellOffIcon}
                title={loaded ? t('notifications.empty') : t('notifications.loading')}
                className="py-10"
              />
            ) : (
              visible.map((n) => {
                const meta = typeMeta[n.type];
                const Icon = meta.icon;
                const href = notificationLink(n, role);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      data-href={href}
                      onClick={() => {
                        // Opens the record it is about (only notifications the role may open are listed).
                        dispatch(markRead(n.id));
                        if (!n.read) saveRead.mutate({ ids: [n.id] });
                        close();
                        void router.navigate({ href });
                      }}
                      className="flex w-full gap-3 border-b border-line px-4 py-3 text-start transition-colors last:border-0 hover:bg-surface-2/70"
                    >
                      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', meta.cls)}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block text-[13px] leading-5',
                            n.read ? 'text-fg-muted' : 'font-medium text-fg'
                          )}
                        >
                          {f.l(n.title)}
                        </span>
                        <span className="block truncate text-xs text-fg-subtle">{f.l(n.body)}</span>
                        <span className="mt-1 block text-[11px] text-fg-subtle">
                          {f.relative(n.time)}
                          {waitingDays(n, nowMs) >= 3 && (
                            <span className="ms-2 font-medium text-warning">
                              {t('notifications.waiting', { n: f.number(waitingDays(n, nowMs)) })}
                            </span>
                          )}
                        </span>
                      </span>
                      {!n.read && (
                        <span
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-highlight"
                          aria-label={t('notifications.unread')}
                        />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </Popover>
  );
}
