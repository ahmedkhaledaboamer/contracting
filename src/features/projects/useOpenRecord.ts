import { useRecordParam } from '../../hooks/useRecordParam';

/**
 * The record a list shows details for, from `?open=<id or code>`. `record` is looked up in all the rows the page
 * loaded (not only the filtered or paged ones).
 */
export function useOpenRecord<T extends { id: string; code?: string }>(rows: readonly T[] | undefined) {
  const [openId, setOpen] = useRecordParam();
  const record = openId ? (rows?.find((r) => r.id === openId || r.code === openId) ?? null) : null;
  return { openId, record, open: (r: T) => setOpen(r.id), close: () => setOpen(null) };
}
