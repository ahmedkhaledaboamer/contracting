const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The last day of each month of a contract term, counted from its first day; the term's own last day ends the list. */
export function monthEnds(start: string, end: string): string[] {
  const [y, m, d] = start.split('-').map(Number);
  const ends: string[] = [];
  for (let k = 1; ; k += 1) {
    const monthDays = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    const day = iso(Date.UTC(y, m - 1 + k, Math.min(d, monthDays)) - DAY);
    if (day >= end) return [...ends, end];
    ends.push(day);
  }
}
