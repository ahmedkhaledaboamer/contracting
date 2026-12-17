import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { getAccessToken } from '../../features/auth/session';
import { insightsRepository } from '../../features/insights/repository';
import { isApiError } from '../../lib/api';
import { page } from '../../lib/layout';
import { ErrorState } from './ErrorState';

/** T-06: what a page shows when it fails, instead of an empty screen. The failure is noted in the server's log. */
export function PageCrash({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  useEffect(() => {
    if (!getAccessToken() || (isApiError(error) && error.kind === 'network')) return;
    void insightsRepository
      .reportError({
        message: ((error instanceof Error && (error.message || error.name)) || 'Error').slice(0, 300),
        page: location.pathname.slice(0, 200),
        requestId: isApiError(error) ? error.requestId : undefined
      })
      .catch(() => undefined);
  }, [error]);
  return (
    <div className={page}>
      <ErrorState
        message={t('common.pageCrash')}
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
      />
    </div>
  );
}
