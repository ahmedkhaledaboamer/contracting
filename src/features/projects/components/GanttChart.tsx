import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { DiamondIcon } from 'lucide-react';
import type { Project, ProjectPhase } from '../../../types/operations';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { currentTime } from '../../../lib/dates';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useOpenRecord } from '../useOpenRecord';

const DAY = 86_400_000;
const PX = 7;
const ROW = 44;
const HEAD = 34;

const dayOf = (iso: string) => Math.floor(new Date(iso).getTime() / DAY);

interface GanttProps {
  project: Project;
  editable: boolean;
  onReschedule: (phaseId: string, days: number) => void;
}

/**
 * Phases, milestones, finish-to-start links and a today line. Bars drag to reschedule; dependents follow. Clicking a
 * bar without dragging it opens the phase's details (`?open=<phase id>`).
 */
export function GanttChart({ project, editable, onReschedule }: GanttProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const [drag, setDrag] = useState<{ id: string; days: number } | null>(null);
  const start = useRef(0);
  const phase = useOpenRecord(project.phases);
  const viewed = phase.record;

  const { from, width, months } = useMemo(() => {
    const days = [
      ...project.phases.flatMap((p) => [p.start, p.end]),
      ...project.milestones.map((m) => m.date),
      new Date().toISOString()
    ].map(dayOf);
    const lo = Math.min(...days) - 7;
    const hi = Math.max(...days) + 14;
    const list: { day: number; label: string }[] = [];
    const cursor = new Date(lo * DAY);
    cursor.setDate(1);
    // "Oct 2026", not "Oct 26" (which reads as a day). The month the chart starts in is labelled at its left edge.
    const monthLabel = new Intl.DateTimeFormat(f.locale, { month: 'short', year: 'numeric' });
    while (cursor.getTime() / DAY < hi) {
      const d = Math.floor(cursor.getTime() / DAY);
      list.push({ day: Math.max(d, lo), label: monthLabel.format(cursor) });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return { from: lo, width: (hi - lo) * PX, months: list };
  }, [project, f.locale]);

  const x = (day: number) => (day - from) * PX;
  const offset = (p: ProjectPhase) => (drag?.id === p.id ? drag.days : 0);
  const height = HEAD + (project.phases.length + 1) * ROW;
  const todayX = x(Math.floor(currentTime() / DAY));

  const down = (e: ReactPointerEvent<HTMLDivElement>, p: ProjectPhase) => {
    if (!editable) {
      phase.open(p);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = e.clientX;
    setDrag({ id: p.id, days: 0 });
  };
  const moveBar = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const dx = (e.clientX - start.current) * (f.isRtl ? -1 : 1);
    setDrag({ ...drag, days: Math.round(dx / PX) });
  };
  const up = () => {
    if (drag && drag.days !== 0) onReschedule(drag.id, drag.days);
    else if (drag) {
      const p = project.phases.find((q) => q.id === drag.id);
      if (p) phase.open(p);
    }
    setDrag(null);
  };

  return (
    <div className="flex overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      {/* Narrower on a phone so the timeline keeps most of the width. */}
      <div className="w-32 shrink-0 border-e border-line sm:w-[200px]">
        <div
          className="flex items-center border-b border-line bg-surface-2/60 px-3 text-xs font-medium text-fg-subtle"
          style={{ height: HEAD }}
        >
          {t('gantt.phase')}
        </div>
        {project.phases.map((p) => (
          <div key={p.id} className="flex flex-col justify-center border-b border-line px-3" style={{ height: ROW }}>
            <p className="truncate text-[13px] font-medium">{f.l(p.name)}</p>
            <p className="text-[11px] tabular-nums text-fg-subtle">
              {f.date(p.start, 'short')} – {f.date(p.end, 'short')}
            </p>
          </div>
        ))}
        <div className="flex items-center px-3 text-[13px] font-medium" style={{ height: ROW }}>
          {t('gantt.milestones')}
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-x-auto">
        <div className="relative" style={{ width, height }}>
          <div className="absolute inset-x-0 top-0 border-b border-line bg-surface-2/60" style={{ height: HEAD }} />
          {months.map((m) => (
            <div
              key={m.day}
              className="absolute top-0 h-full border-s border-line"
              style={{ insetInlineStart: x(m.day) }}
            >
              <span className="absolute top-2 whitespace-nowrap ps-1.5 text-[11px] text-fg-subtle">{m.label}</span>
            </div>
          ))}
          {project.phases.map((p, i) => (
            <div
              key={p.id}
              className="absolute inset-x-0 border-b border-line"
              style={{ top: HEAD + i * ROW, height: ROW }}
            />
          ))}

          {/* finish-to-start links; mirrored with the layout in RTL */}
          <svg
            className="pointer-events-none absolute inset-0 text-fg-subtle"
            width={width}
            height={height}
            style={{ transform: f.isRtl ? 'scaleX(-1)' : undefined }}
            aria-hidden
          >
            {project.phases.flatMap((p, i) =>
              p.dependsOn.map((dep) => {
                const pi = project.phases.findIndex((q) => q.id === dep);
                const pre = project.phases[pi];
                if (!pre) return null;
                const x1 = x(dayOf(pre.end) + offset(pre));
                const x2 = x(dayOf(p.start) + offset(p));
                const y1 = HEAD + pi * ROW + ROW / 2;
                const y2 = HEAD + i * ROW + ROW / 2;
                const elbow = Math.max(x1, x2) + 0;
                return (
                  <path
                    key={`${dep}-${p.id}`}
                    d={`M${x1} ${y1} H${elbow + 6} V${y2 - 12} H${x2 - 6} V${y2} H${x2}`}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.55}
                    strokeWidth={1.25}
                  />
                );
              })
            )}
          </svg>

          {project.phases.map((p, i) => {
            const left = x(dayOf(p.start) + offset(p));
            const w = Math.max((dayOf(p.end) - dayOf(p.start)) * PX, 10);
            return (
              <div
                key={p.id}
                role="slider"
                aria-label={f.l(p.name)}
                aria-valuenow={p.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                tabIndex={0}
                data-phase={p.id}
                onPointerDown={(e) => down(e, p)}
                onPointerMove={moveBar}
                onPointerUp={up}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') phase.open(p);
                  if (!editable) return;
                  if (e.key === 'ArrowRight') onReschedule(p.id, f.isRtl ? -1 : 1);
                  if (e.key === 'ArrowLeft') onReschedule(p.id, f.isRtl ? 1 : -1);
                }}
                title={`${f.l(p.name)} · ${f.percent(p.progress)}`}
                className={cn(
                  'absolute touch-none overflow-hidden rounded-md bg-primary-soft ring-1 ring-accent/30 outline-none focus-visible:ring-2',
                  editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                  drag?.id === p.id && 'shadow-pop'
                )}
                style={{ top: HEAD + i * ROW + 10, height: ROW - 20, insetInlineStart: left, width: w }}
              >
                <div className="h-full bg-highlight" style={{ width: `${p.progress}%` }} />
              </div>
            );
          })}

          {project.milestones.map((m) => (
            <span
              key={m.id}
              title={`${f.l(m.name)} · ${f.date(m.date)}`}
              className={cn(
                'absolute -translate-y-1/2 rtl:translate-x-1/2 ltr:-translate-x-1/2',
                m.done ? 'text-success' : 'text-warning'
              )}
              style={{ top: HEAD + project.phases.length * ROW + ROW / 2, insetInlineStart: x(dayOf(m.date)) }}
            >
              <DiamondIcon className="size-4 fill-current" />
            </span>
          ))}

          <div
            className="pointer-events-none absolute top-0 h-full w-px bg-danger"
            style={{ insetInlineStart: todayX }}
          >
            <span className="absolute bottom-1 whitespace-nowrap rounded bg-danger px-1 text-[10px] font-medium text-white ltr:-translate-x-1/2 rtl:translate-x-1/2">
              {t('gantt.today')}
            </span>
          </div>
        </div>
      </div>
      <RecordDetails
        open={viewed !== null}
        onClose={phase.close}
        title={viewed ? `${f.l(viewed.name)} · ${project.code}` : ''}
        subtitle={viewed ? f.percent(viewed.progress) : undefined}
        size="md"
        fields={
          viewed
            ? [
                { label: t('projects.start'), value: f.date(viewed.start) },
                { label: t('projects.col.end'), value: f.date(viewed.end) },
                {
                  label: t('recProj.duration'),
                  value: t('common.daysValue', { n: f.number(Math.max(dayOf(viewed.end) - dayOf(viewed.start), 0)) })
                },
                { label: t('common.progress'), value: f.percent(viewed.progress) },
                {
                  label: t('recProj.dependsOn'),
                  value: viewed.dependsOn.length
                    ? viewed.dependsOn
                        .map((id) => project.phases.find((q) => q.id === id))
                        .filter((q): q is ProjectPhase => Boolean(q))
                        .map((q) => f.l(q.name))
                        .join(' · ')
                    : '—',
                  full: true
                }
              ]
            : []
        }
      />
    </div>
  );
}
