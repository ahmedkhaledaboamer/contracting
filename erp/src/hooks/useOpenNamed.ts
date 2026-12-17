import { useEffect, useRef } from 'react';

/**
 * Opens the details of the one record an older drill-down link names (`?invoice=`, `?payment=`, `?ticket=`, `?q=`…),
 * once per value, after the page's data has loaded. The link's filter stays, so closing the details leaves the list
 * narrowed to that record. `isMatch` compares the wanted value with a row's id or code.
 */
export function useOpenNamed<T>(
  rows: readonly T[] | undefined,
  wanted: string | undefined,
  isMatch: (row: T, wanted: string) => boolean,
  open: (row: T) => void
) {
  const handled = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!wanted) {
      handled.current = undefined;
      return;
    }
    if (!rows || handled.current === wanted) return;
    handled.current = wanted;
    const hit = rows.find((r) => isMatch(r, wanted));
    if (hit) open(hit);
  }, [rows, wanted, isMatch, open]);
}
