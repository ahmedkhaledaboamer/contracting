import { useMemo, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../lib/table';
import { CalendarDaysIcon, CalendarRangeIcon, Clock3Icon, ListIcon, PlusIcon } from 'lucide-react';
import type { CalendarEntry } from '../../../types/records';
import { departmentById } from '../../../config/departments';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { MonthCalendar } from '../../../components/ui/MonthCalendar';
import { TimeGridCalendar } from '../../../components/ui/TimeGridCalendar';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Button } from '../../../components/ui/Button';
import { CalendarEventDialogs } from '../components/CalendarEventDialogs';
import { Skeleton } from '../../../components/ui/Skeleton';
import { calendarKeys } from '../../../lib/api/queryKeys';
import { useList } from '../../../lib/api/useCommand';
import { insightsRepository } from '../../insights/repository';
import { useAppDispatch, useAppSelector } from '../../../store';
import { setCalendarView, type CalendarView } from '../../../store/uiSlice';
import { useRecordParam } from '../../../hooks/useRecordParam';

export function CalendarPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<CalendarEntry>();
  const dispatch = useAppDispatch();
  const view = useAppSelector((state) => state.ui.calendarView);
  const { data, isLoading, isError, refetch } = useList(calendarKeys.list(), insightsRepository.calendar);
  // Staff events come back already narrowed to their creator, attendees, CEO and GM.
  const rows = useMemo(
    () => (data ?? []).filter((e) => e.kind === 'event' || (can(e.dept, 'view') && inScope(e))),
    [data, can, inScope]
  );
  // `?open=<event id>` opens a staff event; `?event=` is the older link form.
  const [openParam, setOpenParam] = useRecordParam();
  const [eventParam, setEventParam] = useRecordParam('event');
  const openEvent = openParam ?? eventParam;
  const closeEvent = () => (openParam ? setOpenParam(null) : setEventParam(null));
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  /** A staff event opens here; any other entry opens its record on its own page (`?open=<id>`). */
  const open = (e: CalendarEntry) => {
    if (e.kind === 'event') return setOpenParam(e.id);
    const query = new URLSearchParams(e.search ?? {}).toString();
    router.history.push(`${e.to}${query ? `?${query}` : ''}`);
  };
  const label = (e: CalendarEntry) => f.l(e.title);
  const calendarItems = useMemo(
    () =>
      rows.map((e) => ({
        id: `${e.kind}-${e.id}`,
        date: e.date,
        end: e.end,
        allDay: e.allDay,
        title: `${t(`calendar.kind.${e.kind}`)} · ${f.l(e.title)}`,
        dot: departmentById[e.dept].dot,
        onClick: () => open(e)
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, t, f]
  );

  const columns = useMemo<ColumnDef<CalendarEntry>[]>(
    () => [
      k.date('date', t('calendar.col.date'), (r) => r.date),
      k.label(
        'kind',
        t('calendar.col.kind'),
        (r) => r.kind,
        (r) => t(`calendar.kind.${r.kind}`)
      ),
      k.text('title', t('calendar.col.title'), label, true),
      k.code(t('calendar.col.code'), (r) => r.code ?? ''),
      k.label(
        'dept',
        t('calendar.col.dept'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept].label)
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t]
  );

  const empty = (
    <EmptyState icon={CalendarDaysIcon} title={t('calendar.emptyTitle')} description={t('calendar.emptyBody')} />
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('calendar.title')}
        description={t('calendar.subtitle')}
        actions={
          <>
            <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setCreating(true)}>
              {t('calendar.event.new')}
            </Button>
            <SegmentedControl<CalendarView>
              ariaLabel={t('content.view')}
              value={view}
              onChange={(next) => dispatch(setCalendarView(next))}
              options={[
                {
                  value: 'day',
                  label: (
                    <>
                      <Clock3Icon />
                      {t('calendar.day')}
                    </>
                  )
                },
                {
                  value: 'week',
                  label: (
                    <>
                      <CalendarRangeIcon />
                      {t('calendar.week')}
                    </>
                  )
                },
                {
                  value: 'month',
                  label: (
                    <>
                      <CalendarDaysIcon />
                      {t('content.month')}
                    </>
                  )
                },
                {
                  value: 'list',
                  label: (
                    <>
                      <ListIcon />
                      {t('content.list')}
                    </>
                  )
                }
              ]}
            />
          </>
        }
      />
      <CalendarEventDialogs
        openId={openEvent}
        onCloseOpen={closeEvent}
        creating={creating}
        onCloseCreate={() => setCreating(false)}
      />

      {view === 'list' ? (
        <DataTable<CalendarEntry>
          data={rows}
          columns={columns}
          getRowId={(r) => `${r.kind}-${r.id}`}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          exportName="calendar"
          exportTitle={t('calendar.title')}
          searchPlaceholder={t('calendar.search')}
          initialSorting={[{ id: 'date', desc: false }]}
          onRowClick={open}
          filters={[
            {
              columnId: 'kind',
              label: t('calendar.col.kind'),
              options: ['event', 'survey', 'followUp', 'contract', 'content', 'visit'].map((v) => ({
                value: v,
                label: t(`calendar.kind.${v}`)
              }))
            }
          ]}
          emptyState={empty}
        />
      ) : isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-[620px] rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>{empty}</Card>
      ) : view === 'month' ? (
        <MonthCalendar items={calendarItems} />
      ) : (
        <TimeGridCalendar items={calendarItems} view={view} />
      )}
    </div>
  );
}
