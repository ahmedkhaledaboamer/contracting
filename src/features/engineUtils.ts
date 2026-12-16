/** Returns the value, or throws the "not found" error the API layer maps to a 404. */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}

let serial = 500;

/** One running number for record ids across all engines, so ids can never collide. */
export const nextSerial = (): number => ++serial;
