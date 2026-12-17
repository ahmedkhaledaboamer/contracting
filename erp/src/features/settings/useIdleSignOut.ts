import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { securitySettingsKeys } from '../../lib/api/queryKeys';
import { insightsRepository } from '../insights/repository';
import { performLogout } from '../auth/session';

const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/** The security settings everyone reads: the session timeout applies to every signed-in user. */
export function useSecuritySettings() {
  return useQuery({
    queryKey: securitySettingsKeys.list(),
    queryFn: ({ signal }) => insightsRepository.securitySettings(undefined, signal),
    staleTime: 5 * 60_000
  });
}

/** Signs the user out after the session timeout of Settings › Security passes without any activity. */
export function useIdleSignOut() {
  const { t } = useTranslation();
  const router = useRouter();
  const minutes = useSecuritySettings().data?.sessionTimeoutMinutes;

  useEffect(() => {
    if (!minutes) return undefined;
    let timer = 0;
    const expire = () => {
      toast.info(t('settings.security.sessions.timedOut', { n: minutes }));
      void performLogout().then(() => router.navigate({ to: '/login' }));
    };
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(expire, minutes * 60_000);
    };
    restart();
    ACTIVITY.forEach((name) => window.addEventListener(name, restart, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      ACTIVITY.forEach((name) => window.removeEventListener(name, restart));
    };
  }, [minutes, router, t]);
}
