import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek
} from 'date-fns';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export interface CalendarItem {
  id: string;
  date: string;
  end?: string;
  allDay?: boolean;
  title: string;
  dot: string;
  onClick?: () => void;
}

/** Month grid shared by the team calendar and the content calendar. */
export function MonthCalendar({ items }: { items: CalendarItem[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  // Phone only: the grid shows dots, and the tapped day's items are listed under it.
  const [picked, setPicked] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(month, { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
      }),
    [month]
  );
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    items.forEach((i) => {
      const key = format(new Date(i.date), 'yyyy-MM-dd');
      map.set(key, [...(map.get(key) ?? []), i]);
    });
    return map;
  }, [items]);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line p-3">
        <h2 className="text-sm font-semibold">{f.dateWith(month, { month: 'long', year: 'numeric' })}</h2>
        <div className="flex items-center gap-1.5">
          <Button size="xs" onClick={() => setMonth(startOfMonth(new Date()))}>
            {t('calendar.today')}
          </Button>
          <Button size="iconSm" aria-label={t('table.previous')} onClick={() => setMonth((m) => addMonths(m, -1))}>
            <ChevronLeftIcon className="rtl:rotate-180" />
          </Button>
          <Button size="iconSm" aria-label={t('table.next')} onClick={() => setMonth((m) => addMonths(m, 1))}>
            <ChevronRightIcon className="rtl:rotate-180" />
          </Button>
        </div>
      </div>
      <div className="sm:overflow-x-auto">
        <div className="grid grid-cols-7 sm:min-w-[720px]">
          {days.slice(0, 7).map((d) => (
            <div
              key={d.toISOString()}
              className="truncate border-b border-line bg-surface-2/60 px-1 py-1.5 text-center text-[11px] font-medium text-fg-subtle sm:px-2 sm:text-start sm:text-xs"
            >
              {f.dateWith(d, { weekday: 'short' })}
            </div>
          ))}
          {days.map((d) => {
            const key = format(d, 'yyyy-MM-dd');
            const list = byDay.get(key) ?? [];
            return (
              <div
                key={d.toISOString()}
                className={cn(
                  'relative min-h-14 border-b border-e border-line p-1 sm:min-h-[104px] sm:p-1.5',
                  !isSameMonth(d, month) && 'bg-surface-2/30',
                  picked === key && 'max-sm:bg-primary-soft/60'
                )}
              >
                <button
                  type="button"
                  className="absolute inset-0 sm:hidden"
                  aria-label={f.dateWith(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                  aria-pressed={picked === key}
                  onClick={() => setPicked(key)}
                />
                <span
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full text-xs tabular-nums',
                    isToday(d)
                      ? 'bg-primary font-semibold text-primary-fg'
                      : isSameMonth(d, month)
                        ? 'text-fg'
                        : 'text-fg-subtle'
                  )}
                >
                  {f.number(d.getDate())}
                </span>
                {list.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-0.5 px-0.5 sm:hidden" aria-hidden>
                    {list.slice(0, 4).map((i) => (
                      <span key={i.id} className={cn('size-1.5 rounded-full', i.dot)} />
                    ))}
                  </span>
                )}
                <ul className="mt-1 hidden space-y-0.5 sm:block">
                  {list.slice(0, 3).map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={i.onClick}
                        title={i.title}
                        className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-start text-[11px] text-fg-muted hover:bg-surface-2"
                      >
                        <span className={cn('size-1.5 shrink-0 rounded-full', i.dot)} />
                        <span className="truncate">{i.title}</span>
                      </button>
                    </li>
                  ))}
                  {list.length > 3 && (
                    <li className="px-1 text-[11px] text-fg-subtle">
                      {t('calendar.more', { n: f.number(list.length - 3) })}
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <PickedDay date={picked} items={byDay.get(picked) ?? []} />
    </div>
  );
}

/** Phone only: the items of the tapped day, full width and easy to tap. */
function PickedDay({ date, items }: { date: string; items: CalendarItem[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <div className="space-y-1.5 p-3 sm:hidden">
      <h3 className="text-xs font-medium text-fg-subtle">
        {f.dateWith(parseISO(date), { weekday: 'long', day: 'numeric', month: 'long' })}
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-fg-subtle">{t('calendar.nothingThisDay')}</p>
      ) : (
        items.map((i) => (
          <button
            key={i.id}
            type="button"
            onClick={i.onClick}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-start text-sm hover:bg-surface-2"
          >
            <span className={cn('size-2 shrink-0 rounded-full', i.dot)} />
            <span className="min-w-0 flex-1">{i.title}</span>
          </button>
        ))
      )}
    </div>
  );
}
