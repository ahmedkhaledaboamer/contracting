import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BadgeCheckIcon, CircleAlertIcon, Clock3Icon, FileWarningIcon, SearchXIcon } from 'lucide-react';
import { isApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { PublicLayout } from '../components/PublicLayout';
import { PortalLoading, PortalMessage } from '../components/PortalStates';
import { useInvoiceVerification } from '../api';

/** The token is read as typed: the router's search parsing could turn an all-digit token into a number. */
const tokenFromUrl = () => {
  try {
    return new URLSearchParams(window.location.search).get('t') ?? '';
  } catch {
    return '';
  }
};

/**
 * The page a tax invoice's QR code opens (/verify/invoice/:code?t=…). Anyone holding the printed invoice can check it:
 * no login, no staff session, nothing beyond what the QR code prints, its status and a masked customer name.
 */
export function VerifyInvoicePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { code = '' } = useParams({ strict: false }) as { code?: string };
  const token = tokenFromUrl();
  const { data: inv, error, isLoading, refetch } = useInvoiceVerification(code, token);

  if (isLoading)
    return (
      <PublicLayout>
        <PortalLoading />
      </PublicLayout>
    );
  if (!inv) {
    const status = isApiError(error) ? error.status : token.length < 8 ? 404 : 0;
    return (
      <PublicLayout>
        {status === 404 || status === 422 ? (
          <PortalMessage
            icon={SearchXIcon}
            tone="danger"
            title={t('portal.verify.invalid')}
            body={t('portal.verify.invalidBody')}
          />
        ) : status === 429 ? (
          <PortalMessage
            icon={Clock3Icon}
            tone="warning"
            title={t('portal.verify.tooMany')}
            body={t('portal.verify.tooManyBody')}
          />
        ) : (
          <PortalMessage
            icon={CircleAlertIcon}
            tone="danger"
            title={t('portal.error.title')}
            body={t('portal.error.body')}
          >
            <button
              type="button"
              onClick={() => void refetch()}
              className="h-11 rounded-lg border border-line px-5 text-sm font-medium hover:bg-surface-2"
            >
              {t('portal.error.retry')}
            </button>
          </PortalMessage>
        )}
      </PublicLayout>
    );
  }

  const amount = (n: number) => f.number(n, { style: 'currency', currency: inv.currency, minimumFractionDigits: 2 });
  const seller = f.l(inv.seller);
  const state = {
    valid: { icon: BadgeCheckIcon, tone: 'success' as const, body: t('portal.verify.validBody', { seller }) },
    cancelled: { icon: SearchXIcon, tone: 'danger' as const, body: t('portal.verify.cancelledBody', { seller }) },
    credited: {
      icon: FileWarningIcon,
      tone: 'warning' as const,
      body: t('portal.verify.creditedBody', { amount: amount(inv.credited) })
    }
  }[inv.status];
  const statusLabel = {
    valid: t('portal.verify.statusValid'),
    cancelled: t('portal.verify.statusCancelled'),
    credited: t('portal.verify.statusCredited')
  }[inv.status];
  const customer = f.l(inv.customer);
  const rows: [string, string][] = [
    [t('portal.verify.seller'), seller],
    [t('portal.verify.trn'), inv.sellerTrn],
    [t('portal.verify.number'), inv.code],
    [t('portal.verify.date'), f.date(inv.issueDate)],
    [t('portal.verify.total'), amount(inv.total)],
    [t('portal.verify.vat'), amount(inv.vat)],
    [t('portal.verify.currency'), inv.currency],
    [t('portal.verify.status'), statusLabel],
    ...(customer ? [[t('portal.verify.customer'), customer] as [string, string]] : []),
    ...(inv.pdf
      ? [
          [
            t('portal.verify.pdf'),
            inv.pdf === 'match' ? t('portal.verify.pdfMatch') : t('portal.verify.pdfAltered')
          ] as [string, string]
        ]
      : [])
  ];
  const Icon = state.icon;

  return (
    <PublicLayout>
      <section
        data-testid="invoice-verification"
        data-status={inv.status}
        className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <p className="text-xs font-medium tracking-wide text-fg-subtle uppercase">{t('portal.verify.heading')}</p>
        <div className="mt-3 flex items-start gap-4">
          <span
            className={cn(
              'flex size-12 shrink-0 items-center justify-center rounded-full',
              state.tone === 'success' && 'bg-success-soft text-success',
              state.tone === 'warning' && 'bg-warning-soft text-warning',
              state.tone === 'danger' && 'bg-danger-soft text-danger'
            )}
          >
            <Icon className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{t(`portal.verify.${inv.status}`)}</h1>
            <p className="mt-1 text-sm text-fg-muted">{state.body}</p>
          </div>
        </div>
        <dl className="mt-6 divide-y divide-line border-t border-line text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="text-end font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </PublicLayout>
  );
}
