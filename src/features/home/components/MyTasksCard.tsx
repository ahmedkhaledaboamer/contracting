import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CalendarClockIcon, CircleCheckBigIcon, MapPinIcon, PaperclipIcon } from 'lucide-react';
import { cityById } from '../../../config/cities';
import { usePermission } from '../../../hooks/usePermission';
import { useClientById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useFollowUps } from '../../sales/recordsApi';

/**
 * The signed-in person's open tasks: Sales follow-ups and the Pre-Sales tasks a site survey raises (visit, then
 * BOQ preparation), each carrying the survey, client, location and the photos / files captured on site.
 */
export function MyTasksCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const { user } = usePermission();
  const { data, isLoading } = useFollowUps();
  const tasks = useMemo(
    () =>
      (data ?? [])
        .filter((x) => x.ownerId === user.id && x.status !== 'done')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [data, user.id]
  );

  return (
    <Card>
      <CardHeader title={t('myWork.tasks')} subtitle={t('myWork.tasksSub')} />
      <div className="space-y-2 px-5 pb-5">
        {isLoading ? (
          <Skeleton className="h-16 rounded-xl" />
        ) : tasks.length === 0 ? (
          <EmptyState icon={CircleCheckBigIcon} title={t('myWork.tasksEmpty')} className="py-6" />
        ) : (
          tasks.map((task) => {
            const overdue = new Date(task.dueDate).getTime() < currentTime();
            const survey = task.kind === 'surveyVisit' || task.kind === 'boqPrep';
            return (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium">{f.l(task.subject)}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                    <span>{f.l(clientById(task.clientId)?.name)}</span>
                    {task.cityId && cityById[task.cityId] && (
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon className="size-3" />
                        {f.l(cityById[task.cityId].name)}
                      </span>
                    )}
                    {(task.attachmentIds?.length ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <PaperclipIcon className="size-3" />
                        {t('myWork.attachments', { n: f.number(task.attachmentIds?.length ?? 0) })}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <CalendarClockIcon className="size-3" />
                      {f.date(task.dueDate)}
                    </span>
                    {overdue && <Badge tone="danger">{t('status.overdue')}</Badge>}
                  </p>
                </div>
                {/* A survey visit opens its survey, BOQ preparation the BOQ register, a follow-up its details. */}
                <Link
                  to={task.kind === 'boqPrep' ? '/presales/boq' : survey ? '/presales/surveys' : '/sales/follow-ups'}
                  search={
                    task.kind === 'surveyVisit' && task.surveyCode
                      ? { survey: task.surveyCode }
                      : survey
                        ? undefined
                        : { open: task.id }
                  }
                  className="inline-flex h-8 items-center rounded-lg border border-line bg-surface px-3 text-[13px] font-medium shadow-card hover:bg-surface-2"
                >
                  {task.surveyCode ?? task.code}
                </Link>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
