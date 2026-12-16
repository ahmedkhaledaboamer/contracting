import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, format, isSameDay, startOfDay, startOfWeek } from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';
import { layoutTimedEvents } from '../../features/workspace/calendarLayout';
import { Button } from './Button';
import type { CalendarItem } from './MonthCalendar';

const HOUR_HEIGHT = 56;
const DAY_MINUTES = 24 * 60;
const WEEK_START = 1 as const;

function itemStart(item: CalendarItem): Date {
  return new Date(item.date);
}

function isAllDay(item: CalendarItem): boolean {
  return item.allDay ?? !item.date.includes('T');
}

export function TimeGridCalendar({ items, view }: { items: CalendarItem[]; view: 'day' | 'week' }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const firstDay = view === 'week' ? startOfWeek(anchor, { weekStartsOn: WEEK_START }) : startOfDay(anchor);
  const days = useMemo(
    () => Array.from({ length: view === 'week' ? 7 : 1 }, (_, index) => addDays(firstDay, index)),
    [firstDay, view]
  );
  const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');
  const dateHeading: Intl.DateTimeFormatOptions = {
    weekday: view === 'week' ? 'short' : 'long',
    day: 'numeric',
    month: view === 'day' ? 'long' : 'short'
  };
  const allDay = items.filter(isAllDay);
  const timedByDay = useMemo(
    () =>
      new Map(
        days.map((day) => {
          const events = items
            .filter((item) => !isAllDay(item) && isSameDay(itemStart(item), day))
            .map((item) => {
              const start = itemStart(item);
              const parsedEnd = item.end ? new Date(item.end) : new Date(start.getTime() + 60 * 60_000);
              return {
                id: item.id,
                start,
                end: parsedEnd > start ? parsedEnd : new Date(start.getTime() + 60 * 60_000)
              };
            });
          return [dayKey(day), layoutTimedEvents(events)] as const;
        })
      ),
    [days, items]
  );
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const now = new Date();
  const move = (direction: -1 | 1) => setAnchor((date) => addDays(date, direction * (view === 'week' ? 7 : 1)));

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line p-3">
        <h2 className="text-sm font-semibold">
          {view === 'week'
            ? `${f.date(days[0].toISOString(), 'short')} - ${f.date(days[days.length - 1].toISOString(), 'short')}`
            : f.date(days[0].toISOString())}
        </h2>
        <div className="flex items-center gap-1.5">
          <Button size="xs" onClick={() => setAnchor(startOfDay(new Date()))}>
            {t('calendar.today')}
          </Button>
          <Button size="iconSm" aria-label={t('table.previous')} onClick={() => move(-1)}>
            <ChevronLeftIcon className="rtl:rotate-180" />
          </Button>
          <Button size="iconSm" aria-label={t('table.next')} onClick={() => move(1)}>
            <ChevronRightIcon className="rtl:rotate-180" />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div
          className="min-w-[760px]"
          style={{ display: 'grid', gridTemplateColumns: `4.5rem repeat(${days.length}, 1fr)` }}
        >
          <div className="border-b border-e border-line bg-surface-2/60" />
          {days.map((day) => (
            <div
              key={dayKey(day)}
              className={cn(
                'border-b border-e border-line bg-surface-2/60 px-2 py-2 text-center text-xs font-medium',
                isSameDay(day, now) && 'text-accent'
              )}
            >
              {f.dateWith(day, dateHeading)}
            </div>
          ))}

          <div className="border-b border-e border-line px-2 py-2 text-xs text-fg-subtle">{t('calendar.allDay')}</div>
          {days.map((day) => (
            <div key={`all-${dayKey(day)}`} className="min-h-11 border-b border-e border-line p-1">
              <div className="flex flex-wrap gap-1">
                {allDay
                  .filter((item) => isSameDay(itemStart(item), day))
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="flex max-w-full items-center gap-1 rounded bg-surface-2 px-1.5 py-1 text-start text-[11px] text-fg-muted hover:bg-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight"
                    >
                      <span className={cn('size-1.5 shrink-0 rounded-full', item.dot)} />
                      <span className="truncate">{item.title}</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>

        <div className="max-h-[680px] min-w-[760px] overflow-y-auto">
          <div
            className="relative"
            style={{
              display: 'grid',
              gridTemplateColumns: `4.5rem repeat(${days.length}, 1fr)`,
              height: 24 * HOUR_HEIGHT
            }}
          >
            <div className="relative border-e border-line">
              {Array.from({ length: 24 }, (_, hour) => (
                <span
                  key={hour}
                  className="absolute end-2 -translate-y-1/2 text-[10px] text-fg-subtle"
                  style={{ top: hour * HOUR_HEIGHT }}
                >
                  {f.time(new Date(2026, 0, 1, hour))}
                </span>
              ))}
            </div>

            {days.map((day) => {
              const layouts = timedByDay.get(dayKey(day)) ?? [];
              const showNow = isSameDay(day, now);
              const nowMinute = now.getHours() * 60 + now.getMinutes();
              return (
                <div
                  key={`grid-${dayKey(day)}`}
                  className="relative border-e border-line"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(to bottom, transparent 0, transparent 55px, var(--color-line) 55px, var(--color-line) 56px)'
                  }}
                >
                  {showNow && (
                    <div
                      aria-label={t('calendar.now')}
                      className="pointer-events-none absolute inset-x-0 z-20 border-t border-danger"
                      style={{ top: (nowMinute / DAY_MINUTES) * 24 * HOUR_HEIGHT }}
                    >
                      <span className="absolute -start-1 -top-1 size-2 rounded-full bg-danger" />
                    </div>
                  )}
                  {layouts.map((layout) => {
                    const item = byId.get(layout.id);
                    if (!item) return null;
                    const width = 100 / layout.columnCount;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        title={`${f.time(layout.start)} - ${f.time(layout.end)} | ${item.title}`}
                        className="absolute z-10 overflow-hidden rounded-md border border-line bg-surface-2 px-1.5 py-1 text-start text-[11px] text-fg-muted shadow-card hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight"
                        style={{
                          top: (layout.startMinute / 60) * HOUR_HEIGHT,
                          height: Math.max(24, (layout.durationMinutes / 60) * HOUR_HEIGHT),
                          insetInlineStart: `${layout.column * width}%`,
                          width: `calc(${width}% - 2px)`
                        }}
                      >
                        <span className="flex items-center gap-1 font-medium text-fg">
                          <span className={cn('size-1.5 shrink-0 rounded-full', item.dot)} />
                          <span className="truncate">{item.title}</span>
                        </span>
                        <span className="block truncate text-[10px]">
                          {f.time(layout.start)} - {f.time(layout.end)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
