interface PayloadItem {
  name?: string | number;
  value?: number | string | (number | string)[];
  color?: string;
  dataKey?: string | number;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: PayloadItem[];
  label?: string | number;
  format?: (v: number) => string;
  labelFormat?: (l: string | number) => string;
  names?: Record<string, string>;
}

/** Theme-aware tooltip used by every Recharts chart. */
export function ChartTooltip({ active, payload, label, format, labelFormat, names }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[160px] rounded-lg border border-line bg-elevated px-3 py-2 text-xs shadow-pop">
      {label !== undefined && <p className="mb-1.5 font-medium text-fg">{labelFormat ? labelFormat(label) : label}</p>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={String(p.dataKey ?? p.name)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-fg-muted">
              <span className="size-2 rounded-sm" style={{ backgroundColor: p.color }} />
              {names?.[String(p.dataKey)] ?? p.name}
            </span>
            <span className="font-medium text-fg tabular-nums">
              {typeof p.value === 'number' && format ? format(p.value) : String(p.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
