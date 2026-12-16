import { useCallback, useMemo } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { SearchInput } from '../lib/drilldownSearch';

type Patch<T> = { [K in keyof T]?: T[K] | undefined };

/**
 * The drill-down filters in the page URL, parsed with the page's own parser. `update` and `remove` rewrite the URL
 * (replace, not push), so the filter chips, the page and a copied link always agree.
 */
export function useDrilldownSearch<T extends object>(parse: (s: SearchInput) => T) {
  const raw = useSearch({ strict: false }) as SearchInput;
  const navigate = useNavigate();
  const search = useMemo(() => parse(raw), [parse, raw]);
  const update = useCallback(
    (patch: Patch<T>) =>
      void navigate({
        to: '.',
        search: (prev: SearchInput) => ({ ...prev, ...patch }),
        replace: true
      }),
    [navigate]
  );
  const remove = useCallback((key: keyof T) => update({ [key]: undefined } as Patch<T>), [update]);
  const clear = useCallback(
    () => update(Object.fromEntries(Object.keys(search).map((key) => [key, undefined])) as Patch<T>),
    [update, search]
  );
  return { search, update, remove, clear };
}
