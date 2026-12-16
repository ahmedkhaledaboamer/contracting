import { Skeleton } from './Skeleton';

export interface StatTile {
  label: string;
  value: string;
  sub?: string;
  to?: string;
}

/** The compact KPI row used at the top of list screens. */
export function StatTiles({ tiles, isLoading }: { tiles: StatTile[]; isLoading?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((s) => (
        <div key={s.label} className="relative rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
          <p className="text-xs text-fg-subtle">{s.label}</p>
          {isLoading ? (
            <Skeleton className="mt-2 h-6 w-24" />
          ) : (
            <p className="mt-1 text-lg font-semibold tabular-nums">{s.value}</p>
          )}
          {s.sub && <p className="text-[11px] text-fg-subtle">{s.sub}</p>}
          {s.to && (
            <a
              href={s.to}
              aria-label={s.label}
              className="absolute inset-0 rounded-xl ring-accent focus:outline-none focus:ring-2"
            />
          )}
        </div>
      ))}
    </div>
  );
}
