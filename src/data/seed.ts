/** Deterministic pseudo-random helpers so mock data is stable between reloads. */
export function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function between(seed: number, min: number, max: number): number {
  return Math.round(min + rand(seed) * (max - min));
}

export function pickBy<T>(arr: readonly T[], seed: number): T {
  return arr[Math.floor(rand(seed) * arr.length) % arr.length];
}
