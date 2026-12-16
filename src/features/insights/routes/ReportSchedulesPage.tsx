import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { CalendarClockIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useEmployeeList, useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { reportScheduleKeys, savedReportKeys } from '../../../lib/api/queryKeys';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { choice, choices } from '../../../lib/validation';
import { ActiveSwitch } from '../../settings/components/ActiveSwitch';
import {
  readsModule,
  reportFrequencies,
  reportPages,
  type ReportFrequency,
  type ReportSchedule,
  type ReportScheduleInput
} from '../reportSchedules';
import { insightsRepository } from '../repository';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const pad = (n: number) => `${String(n).padStart(2, '0')}:00`;

const schema = z
  .object({
    report: choice(),
    frequency: choice<ReportFrequency>(),
    weekday: z.string(),
    monthDay: z.string(),
    hour: choice(),
    recipientIds: choices(),
    email: choice<'yes' | 'no'>()
  })
  .transform(({ weekday, monthDay, hour, email, ...v }): Omit<ReportScheduleInput, 'active'> => ({
    ...v,
    day: v.frequency === 'daily' ? undefined : Number(v.frequency === 'weekly' ? weekday : monthDay),
    hour: Number(hour),
    email: email === 'yes'
  }));

/** RPT-01: reports sent daily, weekly or monthly to staff who may read them. */
export function ReportSchedulesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user, isExec } = usePermission();
  const employees = useEmployeeList();
  const nameOf = useEmployeeName();
  const seesSaved = mayCall(role, 'insights', 'listReports', true);
  const saved = useList(savedReportKeys.list(), insightsRepository.listReports, { enabled: seesSaved });
  const { data, isLoading, isError, refetch } = useList(
    reportScheduleKeys.list(),
    insightsRepository.listReportSchedules
  );
  const create = useCommand(insightsRepository.saveReportSchedule);
  const update = useCommand(insightsRepository.updateReportSchedule);
  const remove = useCommand(insightsRepository.deleteReportSchedule);
  const [editing, setEditing] = useState<ReportSchedule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ReportSchedule | null>(null);

  // 2 January 2000 was a Sunday: day 0 of the week.
  const weekday = (n: number) => f.dateWith(new Date(2000, 0, 2 + n), { weekday: 'long' });
  const reportName = (id: string) =>
    reportPages[id] ? f.l(reportPages[id].label) : (saved.data?.find((r) => `saved:${r.id}` === id)?.name ?? id);
  const reports = [
    ...Object.entries(reportPages)
      .filter(([, p]) => p.reads(role))
      .map(([id]) => id),
    ...(saved.data ?? []).filter((r) => readsModule(role, r.module)).map((r) => `saved:${r.id}`)
  ];
  const when = (s: ReportSchedule) =>
    [
      t(`insights.schedule.every.${s.frequency}`),
      s.frequency === 'weekly' && weekday(s.day ?? 0),
      s.frequency === 'monthly' && f.number(s.day ?? 1),
      pad(s.hour)
    ]
      .filter(Boolean)
      .join(' · ');
  const failed = (e: unknown) => toast.error(errorText(t, e));
  const current = editing === 'new' ? null : editing;

  return (
    <div className={page}>
      <PageHeader
        title={t('insights.schedule.title')}
        description={t('insights.schedule.subtitle')}
        actions={
          reports.length > 0 && (
            <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setEditing('new')}>
              {t('insights.schedule.add')}
            </Button>
          )
        }
      />
      {isLoading ? (
        <Skeleton className="h-40" />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <EmptyState
          icon={CalendarClockIcon}
          title={t('insights.schedule.emptyTitle')}
          description={t('insights.schedule.emptyBody')}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((s) => {
            const mine = s.createdBy === user.id || isExec;
            const { report, frequency, day, hour, recipientIds, email } = s;
            return (
              <li key={s.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{reportName(s.report)}</p>
                      <p className="text-xs text-fg-subtle">{when(s)}</p>
                    </div>
                    {mine && (
                      <ActiveSwitch
                        checked={s.active}
                        label={t('insights.schedule.active')}
                        onChange={(active) =>
                          update.mutate(
                            { id: s.id, report, frequency, day, hour, recipientIds, email, active },
                            { onError: failed }
                          )
                        }
                      />
                    )}
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-fg-subtle">{t('insights.schedule.recipients')}</dt>
                    <dd className="text-fg-muted">
                      {s.recipientIds.map((id) => nameOf(id, f.l)).join(f.isRtl ? '، ' : ', ')}
                    </dd>
                    <dt className="text-fg-subtle">{t('insights.schedule.by')}</dt>
                    <dd className="text-fg-muted">{nameOf(s.createdBy, f.l)}</dd>
                    {s.active && (
                      <>
                        <dt className="text-fg-subtle">{t('insights.schedule.next')}</dt>
                        <dd className="text-fg-muted">{f.date(s.nextRunAt)}</dd>
                      </>
                    )}
                    <dt className="text-fg-subtle">{t('insights.schedule.last')}</dt>
                    <dd className="text-fg-muted">
                      {s.lastRunAt ? f.date(s.lastRunAt) : t('insights.schedule.never')}
                    </dd>
                  </dl>
                  {mine && (
                    <div className="mt-auto flex justify-end gap-2">
                      <Button size="sm" icon={<PencilIcon />} onClick={() => setEditing(s)}>
                        {t('insights.schedule.edit')}
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Trash2Icon />} onClick={() => setDeleting(s)}>
                        {t('common.remove')}
                      </Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? t('insights.schedule.edit') : t('insights.schedule.add')}
        submitLabel={t('common.save')}
        schema={schema}
        busy={create.isPending || update.isPending}
        serverError={current ? update.error : create.error}
        initial={
          current
            ? {
                report: current.report,
                frequency: current.frequency,
                weekday: String(current.frequency === 'weekly' ? current.day : 0),
                monthDay: String(current.frequency === 'monthly' ? current.day : 1),
                hour: String(current.hour),
                recipientIds: current.recipientIds,
                email: current.email ? 'yes' : 'no'
              }
            : {
                report: reports[0] ?? '',
                frequency: 'weekly',
                weekday: '0',
                monthDay: '1',
                hour: '8',
                recipientIds: [user.id],
                email: 'no'
              }
        }
        fields={[
          {
            name: 'report',
            label: t('insights.schedule.report'),
            type: 'select',
            required: true,
            options: reports.map((id) => ({ value: id, label: reportName(id) }))
          },
          {
            name: 'frequency',
            label: t('insights.schedule.frequency'),
            type: 'select',
            required: true,
            options: reportFrequencies.map((v) => ({ value: v, label: t(`insights.schedule.every.${v}`) }))
          },
          {
            name: 'weekday',
            label: t('insights.schedule.weekday'),
            type: 'select',
            showWhen: (v) => v.frequency === 'weekly',
            options: range(0, 6).map((n) => ({ value: String(n), label: weekday(n) }))
          },
          {
            name: 'monthDay',
            label: t('insights.schedule.monthDay'),
            type: 'select',
            showWhen: (v) => v.frequency === 'monthly',
            options: range(1, 28).map((n) => ({ value: String(n), label: f.number(n) }))
          },
          {
            name: 'hour',
            label: t('insights.schedule.hour'),
            type: 'select',
            required: true,
            options: range(0, 23).map((n) => ({ value: String(n), label: pad(n) }))
          },
          {
            name: 'email',
            label: t('insights.schedule.email'),
            hint: t('insights.schedule.emailHint'),
            type: 'select',
            required: true,
            options: [
              { value: 'no', label: t('opsForms.no') },
              { value: 'yes', label: t('opsForms.yes') }
            ]
          },
          {
            name: 'recipientIds',
            label: t('insights.schedule.recipients'),
            // The API refuses anyone who may not read the report.
            hint: t('insights.schedule.recipientsHint'),
            type: 'multiselect',
            required: true,
            full: true,
            options: employees.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        onSubmit={(values) => {
          const done = {
            onSuccess: () => {
              toast.success(t('insights.schedule.saved'));
              setEditing(null);
            },
            onError: failed
          };
          if (current) update.mutate({ ...values, id: current.id, active: current.active }, done);
          else create.mutate({ ...values, active: true }, done);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('insights.schedule.deleteTitle')}
        description={t('insights.schedule.deleteBody')}
        confirmLabel={t('common.remove')}
        onConfirm={() => {
          if (deleting)
            remove.mutate(
              { id: deleting.id },
              { onSuccess: () => toast.success(t('insights.schedule.deleted')), onError: failed }
            );
          setDeleting(null);
        }}
      />
    </div>
  );
}
