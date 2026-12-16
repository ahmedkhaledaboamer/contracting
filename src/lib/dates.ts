const DAY = 86_400_000;

/** Current time in ms. Screens use it for relative figures such as "overdue", which only need to be roughly current. */
export function currentTime(): number {
  return Date.now();
}

export function daysAgo(n: number): string {
  return new Date(Date.now() - n * DAY).toISOString();
}

export function daysFromNow(n: number): string {
  return new Date(Date.now() + n * DAY).toISOString();
}

export function hoursAgo(n: number): string {
  return new Date(Date.now() - n * 3_600_000).toISOString();
}
