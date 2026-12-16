import { type ReactNode } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { findNavItem } from '../../config/navigation';
import { usePermission } from '../../hooks/usePermission';
import { canSeeNav } from '../../lib/permissions';
import { isFeatureOn } from '../../config/features';

// Loaded with the shell (it is small): a lazy component rendered from inside a guard made React warn about a
// suspended use() call every time a role opened a page it may not see.
import { ForbiddenPage } from '../../features/system/routes/ForbiddenPage';

/** Route-level permission guard: renders a 403 page when the current role cannot view the route's department. */
export function RouteGuard({ children }: { children: ReactNode }) {
  // Both the address being navigated to and the page still on screen: while the next route loads the router keeps
  // rendering the previous page, so checking only the new address let a forbidden page mount for a moment (and
  // fetch its data) when leaving it. Blocking if either is forbidden closes both directions.
  const target = useRouterState({ select: (s) => s.location.pathname });
  const shown = useRouterState({ select: (s) => (s.resolvedLocation ?? s.location).pathname });
  const { role } = usePermission();
  const blocked = [target, shown].map((path) => findNavItem(path)).find((item) => item && !canSeeNav(role, item));
  if (blocked)
    return (
      <ForbiddenPage
        moduleLabel={blocked.label}
        featureOff={Boolean(blocked.feature && !isFeatureOn(blocked.feature))}
      />
    );
  return <>{children}</>;
}
