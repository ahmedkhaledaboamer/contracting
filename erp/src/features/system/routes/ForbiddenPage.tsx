import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, LockKeyholeIcon } from 'lucide-react';
import type { L } from '../../../types/domain';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';

/** `featureOff`: the page belongs to a feature that is switched off, so no role can open it (not a role limit). */
export function ForbiddenPage({ moduleLabel, featureOff = false }: { moduleLabel?: L; featureOff?: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { roleDef } = usePermission();
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-2xl border border-line bg-surface shadow-card">
          <LockKeyholeIcon className="size-7 text-fg-subtle" />
        </div>
        <p className="font-mono text-sm font-medium text-accent">403</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('errors.forbiddenTitle')}</h1>
        <p className="mt-2 text-sm text-fg-muted">
          {featureOff
            ? t('errors.featureOffBody', { module: moduleLabel ? f.l(moduleLabel) : t('errors.thisPage') })
            : t('errors.forbiddenBody', {
                role: f.l(roleDef.label),
                module: moduleLabel ? f.l(moduleLabel) : t('errors.thisPage')
              })}
        </p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
          >
            <ArrowLeftIcon className="size-4 rtl:rotate-180" />
            {t('errors.backHome')}
          </Link>
        </div>
        <p className="mt-4 text-xs text-fg-subtle">{t('errors.switchRoleHint')}</p>
      </div>
    </div>
  );
}
