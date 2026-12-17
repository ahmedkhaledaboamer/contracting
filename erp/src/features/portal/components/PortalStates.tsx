import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlertIcon, Clock3Icon, LinkIcon, LoaderCircleIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../lib/cn';
import type { LinkProblem } from '../api';

/** A full-card message: success, failure or a link problem. */
export function PortalMessage({
  icon: Icon,
  tone = 'neutral',
  title,
  body,
  children
}: {
  icon: LucideIcon;
  tone?: 'neutral' | 'success' | 'danger' | 'warning';
  title: string;
  body?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      role="status"
      className="rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-card sm:px-10"
    >
      <span
        className={cn(
          'mx-auto mb-4 flex size-14 items-center justify-center rounded-full',
          tone === 'success' && 'bg-success-soft text-success',
          tone === 'danger' && 'bg-danger-soft text-danger',
          tone === 'warning' && 'bg-warning-soft text-warning',
          tone === 'neutral' && 'bg-surface-2 text-fg-muted'
        )}
      >
        <Icon className="size-7" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {body && <div className="mx-auto mt-2 max-w-md text-sm text-fg-muted">{body}</div>}
      {children && <div className="mt-6 flex flex-col items-center gap-2">{children}</div>}
    </section>
  );
}

export function PortalLoading() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-24 text-sm text-fg-muted">
      <LoaderCircleIcon className="size-6 animate-spin text-highlight" aria-hidden />
      {t('portal.loading')}
    </div>
  );
}

/** Invalid, expired or unreachable links: the customer is told what happened and who to contact. */
export function LinkProblemState({ problem, onRetry }: { problem: LinkProblem; onRetry: () => void }) {
  const { t } = useTranslation();
  if (problem === 'invalid')
    return (
      <PortalMessage icon={LinkIcon} tone="danger" title={t('portal.invalid.title')} body={t('portal.invalid.body')} />
    );
  if (problem === 'revoked')
    return (
      <PortalMessage icon={LinkIcon} tone="warning" title={t('portal.revoked.title')} body={t('portal.revoked.body')} />
    );
  if (problem === 'expired')
    return (
      <PortalMessage
        icon={Clock3Icon}
        tone="warning"
        title={t('portal.expired.title')}
        body={t('portal.expired.body')}
      />
    );
  return (
    <PortalMessage icon={CircleAlertIcon} tone="danger" title={t('portal.error.title')} body={t('portal.error.body')}>
      <button
        type="button"
        onClick={onRetry}
        className="h-11 rounded-lg border border-line px-5 text-sm font-medium hover:bg-surface-2"
      >
        {t('portal.error.retry')}
      </button>
    </PortalMessage>
  );
}
