import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { RecordLink } from '../components/ui/RecordDetails';
import { usePermission } from './usePermission';
import { useRecordParam } from './useRecordParam';

/** Finds the record a `?open=` value names: by id first, then by any of its other keys (code, number). */
export function findOpenRecord<T>(
  rows: readonly T[] | undefined,
  openId: string | null,
  getId: (row: T) => string,
  keys?: (row: T) => (string | undefined)[]
): T | null {
  if (!openId || !rows) return null;
  return rows.find((r) => getId(r) === openId) ?? rows.find((r) => keys?.(r).includes(openId)) ?? null;
}

/**
 * The record whose details are open on a list page (`?open=<id>`), looked up in the page's full data (not the
 * filtered page). When the data has loaded and the record is not there, shows `records.notFound` and clears the param.
 * `drill` is a drill-down value that names one record (`code=`, `survey=`): it opens that record too, and closing
 * the dialog keeps the filter.
 */
export function useOpenRecord<T>(
  rows: readonly T[] | undefined,
  getId: (row: T) => string,
  options: { keys?: (row: T) => (string | undefined)[]; param?: string; drill?: string } = {}
) {
  const { t } = useTranslation();
  const [openId, setOpen] = useRecordParam(options.param);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const { keys, drill } = options;
  const target = openId ?? (drill && drill !== dismissed ? drill : null);
  const record = useMemo(() => findOpenRecord(rows, target, getId, keys), [rows, target, getId, keys]);
  const missing = Boolean(openId && rows && !record);
  useEffect(() => {
    if (!missing) return;
    toast.error(t('records.notFound'), { id: 'record-not-found' });
    setOpen(null);
  }, [missing, setOpen, t]);
  const open = useCallback((row: T) => setOpen(getId(row)), [setOpen, getId]);
  const close = useCallback(() => {
    if (openId) setOpen(null);
    else if (drill) setDismissed(drill);
  }, [openId, drill, setOpen]);
  return { record, openId, open, close };
}

/** Related-record links for a details dialog, kept only when the role may open the target page. */
export function useRecordLinks() {
  const { canNav } = usePermission();
  return useCallback(
    (items: { nav: string; label: ReactNode; to: string | null | undefined | false }[]): RecordLink[] =>
      items.filter((i) => i.to && canNav(i.nav)).map((i) => ({ label: i.label, to: i.to as string })),
    [canNav]
  );
}
