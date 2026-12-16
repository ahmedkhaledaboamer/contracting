/** The record a `?open=` link names, by id or code, in the full list (not the filtered page). */
export const findRecord = <T extends { id: string; code?: string }>(list: T[] | undefined, id: string | null) =>
  id ? list?.find((r) => r.id === id || r.code === id) : undefined;
