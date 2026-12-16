import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, CompassIcon } from 'lucide-react';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-canvas p-6 text-fg">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-2xl border border-line bg-surface shadow-card">
          <CompassIcon className="size-7 text-fg-subtle" />
        </div>
        <p className="font-mono text-sm font-medium text-accent">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('errors.notFoundTitle')}</h1>
        <p className="mt-2 text-sm text-fg-muted">{t('errors.notFoundBody')}</p>
        <Link
          to="/"
          className="mt-6 inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
        >
          <ArrowLeftIcon className="size-4 rtl:rotate-180" />
          {t('errors.backHome')}
        </Link>
      </div>
    </div>
  );
}
