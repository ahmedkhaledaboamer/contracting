import { useTranslation } from 'react-i18next';
import { APP_NAME, brandAssets } from '../../config/brand';

/**
 * Full-screen loading state while the app frame itself is loading: after a refresh, or when opening a customer
 * link. It matches the splash in index.html exactly, so the hand-over from HTML to React is invisible.
 */
export function AppSplash() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-canvas"
    >
      {brandAssets.mark && <img src={brandAssets.mark} alt={APP_NAME} className="h-16 w-40 object-contain" />}
      <div className="h-[3px] w-40 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="splash-bar h-full w-2/5 rounded-full bg-highlight" />
      </div>
      <span className="sr-only">{t('portal.loading')}</span>
    </div>
  );
}
