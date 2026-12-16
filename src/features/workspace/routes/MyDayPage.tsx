import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { InboxIcon, ListChecksIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { usePermission } from '../../../hooks/usePermission';
import { myDayKeys } from '../../../lib/api/queryKeys';
import { useList } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { businessDay } from '../../../utils/periods';
import { canOpenLink } from '../../insights/notificationVisibility';
import { usePendingApprovals } from '../hooks/usePendingApprovals';
import { myDayLinks, type MyDayItem } from '../myDay';
import { workspaceRepository } from '../repository';

/** UX-01: one person's work, late first, then today and the coming week. Built for a phone first. */
export function MyDayPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, canNav } = usePermission();
  const approvals = usePendingApprovals();
  const { data, isLoading, isError, refetch } = useList(myDayKeys.list(), workspaceRepository.myDay);
  const [today] = useState(() => businessDay(Date.now()));
  const dayOf = (x: MyDayItem) => businessDay(Date.parse(x.date));
  const items = data ?? [];
  const groups = [
    { id: 'late', rows: items.filter((x) => dayOf(x) < today) },
    { id: 'today', rows: items.filter((x) => dayOf(x) === today) },
    { id: 'next', rows: items.filter((x) => dayOf(x) > today) }
  ];

  const line = (x: MyDayItem) => {
    const to = myDayLinks(x).find((link) => canOpenLink(role, link));
    const body = (
      <>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-fg">{f.l(x.title)}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
            <span className="font-mono">{x.code}</span>
            <span>{f.date(x.date)}</span>
            {(x.kind === 'event' || x.kind === 'survey' || x.kind === 'ticket') && <span>{f.time(x.date)}</span>}
          </p>
        </div>
        <Badge>{t(`myDay.kind.${x.kind}`)}</Badge>
      </>
    );
    const look = 'flex min-h-14 items-center gap-3 px-4 py-2.5';
    return (
      <li key={`${x.kind}-${x.id}`}>
        {to ? (
          <Link to={to} className={`${look} hover:bg-surface-2`}>
            {body}
          </Link>
        ) : (
          <div className={look}>{body}</div>
        )}
      </li>
    );
  };

  return (
    <div className={page}>
      <PageHeader title={t('myDay.title')} description={t('myDay.subtitle')} />
      {approvals > 0 && canNav('approvals') && (
        <Link to="/approvals" className="block">
          <Card className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <InboxIcon className="size-5 shrink-0 text-accent" />
            <span className="flex-1 text-sm font-medium text-fg">{t('myDay.approvals')}</span>
            <Badge tone="primary">{f.number(approvals)}</Badge>
          </Card>
        </Link>
      )}
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={ListChecksIcon} title={t('myDay.emptyTitle')} description={t('myDay.emptyBody')} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {groups.map((g) => (
            <Card key={g.id}>
              <CardHeader
                title={t(`myDay.${g.id}`)}
                action={
                  <Badge tone={g.id === 'late' && g.rows.length > 0 ? 'danger' : 'neutral'}>
                    {f.number(g.rows.length)}
                  </Badge>
                }
              />
              {g.rows.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-fg-subtle">{t('myDay.none')}</p>
              ) : (
                <ul className="divide-y divide-line">{g.rows.map(line)}</ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
