import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../lib/format';

/** "3 days late", "1 day early" or "On time"; a dash before the task has dates to compare. */
export function useVarianceText() {
  const { t } = useTranslation();
  const f = useFormat();
  return useCallback(
    (days: number | undefined) =>
      days === undefined
        ? '—'
        : days > 0
          ? t('projects.plan.late', { n: f.number(days) })
          : days < 0
            ? t('projects.plan.early', { n: f.number(-days) })
            : t('projects.plan.onTime'),
    [t, f]
  );
}
