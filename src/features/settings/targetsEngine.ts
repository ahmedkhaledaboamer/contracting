import type { OwnTargets, TargetMeasure, TargetValues } from '../../types/settings';

/** The measures, in the order Settings › Targets shows them. Money measures are in AED. */
export const targetMeasures: TargetMeasure[] = [
  'newLeads',
  'followUps',
  'surveys',
  'quotationsSent',
  'dealsWon',
  'wonValue',
  'collections'
];

export const moneyMeasures: ReadonlySet<TargetMeasure> = new Set(['wonValue', 'collections']);

export const monthOf = (date: Date | string): string => {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** The month `n` months after `month` (YYYY-MM); negative goes back. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthOf(d);
}

export interface ResolvedTargets {
  values: TargetValues;
  source: 'own' | 'defaults';
}

/**
 * An engineer's targets for a month: their own targets for that month when set, otherwise the defaults. The defaults
 * are read live, so changing them updates every month that uses them straight away.
 */
export function resolveTargets(
  settings: { defaults: TargetValues; own: OwnTargets[] },
  engineerId: string,
  month: string
): ResolvedTargets {
  const own = settings.own.find((o) => o.engineerId === engineerId && o.month === month);
  return own ? { values: { ...own.values }, source: 'own' } : { values: { ...settings.defaults }, source: 'defaults' };
}

export function validateTargets(values: TargetValues): void {
  targetMeasures.forEach((m) => {
    const v = values[m];
    if (!Number.isFinite(v) || v < 0) throw new Error('settings.targets.err.negative');
  });
}

/** Sets (or replaces) an engineer's own targets for a month. */
export function setOwnTargets(own: OwnTargets[], entry: OwnTargets): OwnTargets[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)) throw new Error('settings.targets.err.month');
  validateTargets(entry.values);
  const rest = own.filter((o) => !(o.engineerId === entry.engineerId && o.month === entry.month));
  return [...rest, { ...entry, values: { ...entry.values } }];
}

/** Drops an engineer's own targets for a month, so the defaults apply again. */
export const resetOwnTargets = (own: OwnTargets[], engineerId: string, month: string): OwnTargets[] =>
  own.filter((o) => !(o.engineerId === engineerId && o.month === month));

/** Rounds up to a figure people would type: 1–2 significant digits. */
export function niceRound(value: number): number {
  if (value <= 0) return 0;
  if (value < 10) return Math.ceil(value);
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.ceil(value / step) * step;
}

/**
 * A recommended monthly target per engineer from history: the average of the months given (each already per
 * engineer), lifted 10% for growth and rounded up.
 */
export function recommendTarget(monthly: number[]): number {
  if (monthly.length === 0) return 0;
  const avg = monthly.reduce((s, v) => s + v, 0) / monthly.length;
  return niceRound(avg * 1.1);
}
