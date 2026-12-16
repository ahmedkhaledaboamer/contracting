import { useCallback } from 'react';
import { useRouter, useRouterState } from '@tanstack/react-router';

/**
 * Which record's details are open on a list page, kept in the URL as `?open=<id>` (or another param), so a
 * notification, a dashboard tile or a shared link opens the record itself. Clicking a row sets it; closing clears it.
 */
export function useRecordParam(param = 'open'): [string | null, (id: string | null) => void] {
  const router = useRouter();
  // While a link moves to another page, the page still on screen must not read the new page's `?open=` (it would
  // not find the record, say so, and clear the param on the new page).
  const searchStr = useRouterState({
    select: (s) =>
      s.resolvedLocation && s.resolvedLocation.pathname !== s.location.pathname ? '' : s.location.searchStr
  });
  const value = new URLSearchParams(searchStr).get(param);
  const set = useCallback(
    (id: string | null) => {
      const { pathname, searchStr: current, hash } = router.state.location;
      const params = new URLSearchParams(current);
      if (id) params.set(param, id);
      else params.delete(param);
      const query = params.toString();
      router.history.push(`${pathname}${query ? `?${query}` : ''}${hash ? `#${hash}` : ''}`);
    },
    [router, param]
  );
  return [value, set];
}
