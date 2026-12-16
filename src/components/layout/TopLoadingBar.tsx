import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useLoadingProgress } from '../../hooks/useLoadingProgress';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A thin brand-coloured bar across the very top of the page while a page loads, data is first fetched, or something is saved.
 * It fills from the inline start (the right in Arabic). Reduced motion shows a still, full-width bar instead.
 */
export function TopLoadingBar() {
  const { t } = useTranslation();
  const routeBusy = useRouterState({ select: (s) => s.status === 'pending' || s.isLoading });
  // First loads only: a background refresh of data already on screen (e.g. notifications) does not flash the bar.
  const fetching = useIsFetching({ predicate: (q) => q.state.data === undefined }) > 0;
  const mutating = useIsMutating() > 0;
  const { visible, value, finishing } = useLoadingProgress(routeBusy || fetching || mutating, {
    trickle: !prefersReducedMotion()
  });

  if (!visible) return null;
  const percent = Math.round(value * 100);
  return (
    <div
      role="progressbar"
      aria-label={t('app.loadingBar')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] print:hidden"
    >
      <div
        className="top-loading-bar absolute inset-y-0 start-0 rounded-e-full"
        style={{ width: `${percent}%`, opacity: finishing ? 0 : 1 }}
      />
    </div>
  );
}
