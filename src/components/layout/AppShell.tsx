import { useEffect, useRef } from 'react';
import { Outlet, useRouterState } from '@tanstack/react-router';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { TopLoadingBar } from './TopLoadingBar';
import { CommandPalette } from './CommandPalette';
import { RouteGuard } from './RouteGuard';
import { NewLeadDialog } from '../../features/sales/components/NewLeadDialog';
import { SelfLeaveDialog } from '../../features/hr/components/SelfLeaveDialog';
import { findNavItem } from '../../config/navigation';
import { useFormat } from '../../lib/format';
import { useQuery } from '@tanstack/react-query';
import { useAppDispatch } from '../../store';
import { notificationsLoaded } from '../../store/notificationsSlice';
import { applyDefaultLanguage } from '../../store/uiSlice';
import { useCompanyProfileQuery } from '../../features/settings/useCompanyProfile';
import { notificationKeys } from '../../lib/api/queryKeys';
import { insightsRepository } from '../../features/insights/repository';
import { APP_NAME } from '../../config/brand';
import { usePermission } from '../../hooks/usePermission';
import { useIdleSignOut } from '../../features/settings/useIdleSignOut';
import { useOutboxSync } from '../../features/technical/fieldOutbox';
import { BreakGlassBanner } from '../../features/security/components/BreakGlassBanner';

/** Keeps the browser tab on the current page's name, in the current language. */
function useDocumentTitle() {
  const f = useFormat();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const label = findNavItem(pathname)?.label;
  const title = label ? `${f.l(label)} · ${APP_NAME}` : APP_NAME;
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/**
 * Loads the notification feed for the signed-in person and hands it to the notification centre. Keyed by person, so
 * switching role loads their own feed; refreshed every few minutes, as the scheduled checks would add new alerts.
 */
function useNotificationFeed() {
  const dispatch = useAppDispatch();
  const { user } = usePermission();
  const { data } = useQuery({
    queryKey: notificationKeys.list({ user: user.id }),
    queryFn: ({ signal }) => insightsRepository.notifications(undefined, signal),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000
  });
  useEffect(() => {
    if (data) dispatch(notificationsLoaded(data));
  }, [data, dispatch]);
}

/** Marks `main` once the route has finished loading and its component has mounted, so its queries have started. */
function useRouteReady() {
  const mainRef = useRef<HTMLElement>(null);
  const href = useRouterState({ select: (s) => s.location.href });
  const isIdle = useRouterState({ select: (s) => s.status === 'idle' && !s.isLoading });

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return undefined;
    if (isIdle) main.dataset.routeReady = 'true';
    return () => {
      delete main.dataset.routeReady;
    };
  }, [href, isIdle]);

  return mainRef;
}

/** Starts someone who has never picked a language in the company's default language (Settings › Company profile). */
function useCompanyDefaultLanguage() {
  const dispatch = useAppDispatch();
  const defaultLanguage = useCompanyProfileQuery().data?.defaultLanguage;
  useEffect(() => {
    if (defaultLanguage) dispatch(applyDefaultLanguage(defaultLanguage));
  }, [defaultLanguage, dispatch]);
}

export function AppShell() {
  const mainRef = useRouteReady();
  useDocumentTitle();
  useNotificationFeed();
  useIdleSignOut();
  useCompanyDefaultLanguage();
  // NFR-06: site updates made offline are sent when the app opens online and whenever the signal returns.
  useOutboxSync();
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-canvas text-fg">
      <TopLoadingBar />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <BreakGlassBanner />
        <main ref={mainRef} id="main" className="min-h-0 flex-1 overflow-y-auto">
          <RouteGuard>
            <Outlet />
          </RouteGuard>
        </main>
      </div>
      <CommandPalette />
      <NewLeadDialog />
      <SelfLeaveDialog />
    </div>
  );
}
