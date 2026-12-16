import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useFormat } from '../../lib/format';
import { ChartTooltip } from './ChartTooltip';

const axis = { fill: 'var(--color-fg-subtle)', fontSize: 11 };

interface BarDatum {
  name: string;
  value: number;
  color?: string;
}

/**
 * Category bars in the same style as the dashboard charts. `horizontal` lays the bars sideways with every category
 * name written out in full beside its bar, for long names (pipeline stages, loss reasons) that would overlap.
 */
export function SimpleBarChart({
  data,
  format,
  label,
  horizontal = false
}: {
  data: BarDatum[];
  format: (v: number) => string;
  label: string;
  horizontal?: boolean;
}) {
  const f = useFormat();
  if (horizontal) {
    return (
      <div className="px-2 pb-3" style={{ height: Math.max(120, data.length * 36 + 24) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis
              type="number"
              reversed={f.isRtl}
              tickFormatter={format}
              tick={axis}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              orientation={f.isRtl ? 'right' : 'left'}
              interval={0}
              width={150}
              tick={{ ...axis, textAnchor: f.isRtl ? 'start' : 'end' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-2)' }}
              content={<ChartTooltip format={format} names={{ value: label }} />}
            />
            <Bar
              dataKey="value"
              radius={f.isRtl ? [4, 0, 0, 4] : [0, 4, 4, 0]}
              maxBarSize={22}
              fill="var(--color-chart-brand)"
            >
              {data.map((d, i) => (
                <Cell key={i} fill={d.color ?? 'var(--color-chart-brand)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }
  return (
    <div className="h-[260px] px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
          <XAxis
            dataKey="name"
            reversed={f.isRtl}
            interval={0}
            tick={{ ...axis, fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            height={44}
          />
          <YAxis
            orientation={f.isRtl ? 'right' : 'left'}
            tickFormatter={format}
            tick={{ ...axis, textAnchor: f.isRtl ? 'end' : undefined }}
            axisLine={false}
            tickLine={false}
            width={f.isRtl ? 92 : 64}
          />
          <Tooltip
            cursor={{ fill: 'var(--color-surface-2)' }}
            content={<ChartTooltip format={format} names={{ value: label }} />}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={32} fill="var(--color-chart-brand)">
            {data.map((d, i) => (
              <Cell key={i} fill={d.color ?? 'var(--color-chart-brand)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Monthly actual bars against a target line. */
export function TargetChart({
  data,
  format,
  names
}: {
  data: { month: string; sales: number; target: number }[];
  format: (v: number) => string;
  names: Record<string, string>;
}) {
  const f = useFormat();
  return (
    <div className="px-2 pb-3">
      {/* Which series is which: bars are the first name, the line the second. */}
      <div className="flex flex-wrap items-center justify-end gap-4 px-3 pb-1 text-xs text-fg-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--color-chart-brand)]" />
          {names.sales}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-[var(--color-chart-green)]" />
          {names.target}
        </span>
      </div>
      <div className="h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="month"
              reversed={f.isRtl}
              tickFormatter={(v: string) => f.date(v, 'month')}
              tick={axis}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              orientation={f.isRtl ? 'right' : 'left'}
              tickFormatter={format}
              tick={{ ...axis, textAnchor: f.isRtl ? 'end' : undefined }}
              axisLine={false}
              tickLine={false}
              width={f.isRtl ? 92 : 64}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-2)' }}
              content={<ChartTooltip format={format} labelFormat={(l) => f.date(String(l), 'medium')} names={names} />}
            />
            <Bar dataKey="sales" fill="var(--color-chart-brand)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Line dataKey="target" type="monotone" stroke="var(--color-chart-green)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function SimpleLineChart({
  data,
  format,
  label
}: {
  data: BarDatum[];
  format: (v: number) => string;
  label: string;
}) {
  const f = useFormat();
  return (
    <div className="h-[260px] px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
          <XAxis dataKey="name" reversed={f.isRtl} tick={{ ...axis, fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis
            orientation={f.isRtl ? 'right' : 'left'}
            tickFormatter={format}
            tick={{ ...axis, textAnchor: f.isRtl ? 'end' : undefined }}
            axisLine={false}
            tickLine={false}
            width={f.isRtl ? 92 : 64}
          />
          <Tooltip content={<ChartTooltip format={format} names={{ value: label }} />} />
          <Line dataKey="value" type="monotone" stroke="var(--color-chart-brand)" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const slices = [
  'var(--color-chart-brand)',
  'var(--color-chart-sky)',
  'var(--color-chart-green)',
  'var(--color-chart-amber)',
  'var(--color-chart-red)',
  'var(--color-chart-pink)',
  'var(--color-chart-violet)',
  'var(--color-chart-teal)'
];

export function SimplePieChart({ data, format }: { data: BarDatum[]; format: (v: number) => string }) {
  return (
    <div className="h-[260px] px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={2}
            stroke="var(--color-surface)"
          >
            {data.map((_, i) => (
              <Cell key={i} fill={slices[i % slices.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip format={format} />} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
