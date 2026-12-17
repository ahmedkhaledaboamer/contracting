import { useEmployeeById } from '../../../hooks/useLookups';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';

export interface FigureRow {
  label: string;
  value: number;
  /** A subtotal or total: shaded and bold. */
  strong?: boolean;
}

/** A column of amounts in a details dialog, read from top to bottom (work done, deductions, what is paid). */
export function FigureList({ title, rows }: { title: string; rows: FigureRow[] }) {
  const f = useFormat();
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium text-fg-subtle">{title}</h3>
      <dl className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {rows.map((r) => (
          <div key={r.label} className={cn('flex justify-between gap-3 px-3 py-1.5', r.strong && 'bg-surface-2')}>
            <dt className={r.strong ? 'font-medium text-fg' : 'text-fg-muted'}>{r.label}</dt>
            <dd className={cn('tabular-nums', r.strong && 'font-semibold')}>
              {Number.isFinite(r.value) ? f.money(r.value, { decimals: 2 }) : '—'}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface HistoryEvent {
  action: string;
  by: string;
  at: string;
  note?: string;
}

/** Who did what to a record and when, newest first. */
export function HistoryList({
  title,
  events,
  label
}: {
  title: string;
  events: HistoryEvent[];
  label: (action: string) => string;
}) {
  const f = useFormat();
  const employeeById = useEmployeeById();
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium text-fg-subtle">{title}</h3>
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {[...events].reverse().map((h, i) => (
          <li key={i} className="px-3 py-2">
            <p className="font-medium">{label(h.action)}</p>
            <p className="text-xs text-fg-subtle">
              {f.l(employeeById(h.by)?.name) || h.by} · {f.date(h.at)} {f.time(h.at)}
              {h.note ? ` · ${h.note}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
