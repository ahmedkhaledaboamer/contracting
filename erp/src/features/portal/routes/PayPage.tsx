import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  CircleCheckBigIcon,
  CircleXIcon,
  CopyCheckIcon,
  CreditCardIcon,
  LoaderCircleIcon,
  LockIcon
} from 'lucide-react';
import type { TestCard } from '../../../types/portal';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { PublicLayout } from '../components/PublicLayout';
import { BankTransfer } from '../components/BankTransfer';
import { TransferProof } from '../components/TransferProof';
import { DueDate } from '../components/DueDate';
import { LinkProblemState, PortalLoading, PortalMessage } from '../components/PortalStates';
import { linkProblem, usePaySession } from '../api';
import { portalRepository } from '../repository';

const newKey = () => globalThis.crypto.randomUUID();

/**
 * The first installment. States: locked (signing not complete), pending (ready to pay), processing (waiting for
 * the gateway's webhook; the page polls), success with the receipt reference, failed with retry, and already paid.
 */
export function PayPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { token = '' } = useParams({ strict: false }) as { token?: string };
  const { data: session, error, isLoading, refetch } = usePaySession(token);
  const pay = useCommand(portalRepository.pay);
  const [card, setCard] = useState<TestCard>('approved');
  /** One key per checkout attempt: a double tap or a network retry reuses it, so the card is charged once. */
  const [attemptKey, setAttemptKey] = useState(newKey);
  const [paidHere, setPaidHere] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  if (isLoading)
    return (
      <PublicLayout>
        <PortalLoading />
      </PublicLayout>
    );
  if (error || !session)
    return (
      <PublicLayout>
        <LinkProblemState problem={linkProblem(error)} onRetry={() => void refetch()} />
      </PublicLayout>
    );

  const money = (v: number) => f.money(v);
  const checkout = session.checkout;
  const processing = checkout?.status === 'processing';
  const failed = checkout?.status === 'failed' && !processing;
  const live = (
    <p className="sr-only" aria-live="polite" role="status">
      {processing ? t('portal.pay.processing.title') : failed ? t('portal.pay.failed.title') : ''}
    </p>
  );

  if (session.availability === 'paid' && checkout?.status === 'succeeded' && paidHere)
    return (
      <PublicLayout expiresAt={session.expiresAt}>
        {live}
        <PortalMessage
          icon={CircleCheckBigIcon}
          tone="success"
          title={t('portal.pay.success.title')}
          body={
            <>
              <p>{t('portal.pay.success.body', { amount: money(checkout.amount) })}</p>
              <p className="mt-2 font-mono text-fg">
                {t('portal.pay.success.receipt', { code: checkout.paymentCode ?? '' })}
              </p>
              <p className="mt-1 text-xs">{t('portal.pay.success.reference', { ref: checkout.reference })}</p>
            </>
          }
        />
      </PublicLayout>
    );
  if (session.availability === 'paid')
    return (
      <PublicLayout expiresAt={session.expiresAt}>
        <PortalMessage
          icon={CopyCheckIcon}
          tone="success"
          title={t('portal.pay.already.title')}
          body={
            <>
              <p>{t('portal.pay.already.body', { code: session.contractCode })}</p>
              {checkout?.paymentCode && (
                <p className="mt-2 font-mono text-fg">
                  {t('portal.pay.success.receipt', { code: checkout.paymentCode })}
                </p>
              )}
              {duplicate && <p className="mt-2 font-medium text-fg">{t('portal.pay.already.duplicate')}</p>}
            </>
          }
        />
      </PublicLayout>
    );
  if (session.availability === 'locked')
    return (
      <PublicLayout expiresAt={session.expiresAt}>
        <PortalMessage
          icon={LockIcon}
          tone="warning"
          title={t('portal.pay.locked.title')}
          body={t('portal.pay.locked.body', { n: f.number(session.pagesLeft) })}
        />
      </PublicLayout>
    );

  const submit = () => {
    setRequestError(null);
    // After a decline, the next attempt is a new checkout with a new key.
    const key = failed ? newKey() : attemptKey;
    if (key !== attemptKey) setAttemptKey(key);
    pay.mutate(
      { token, idempotencyKey: key, card },
      {
        onSuccess: (r) => {
          setPaidHere(true);
          setDuplicate(r.outcome === 'alreadyPaid' && r.duplicateIgnored);
        },
        onError: (e) => setRequestError(errorText(t, e, 'portal.error.body'))
      }
    );
  };

  return (
    <PublicLayout expiresAt={session.expiresAt}>
      {live}
      <div className="space-y-5">
        <div>
          <p className="text-sm text-fg-muted">
            {f.l(session.company)} · {t('portal.sign.for', { name: f.l(session.clientName) })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('portal.pay.title')}</h1>
          <p className="mt-1 font-mono text-xs text-fg-subtle">
            {t('portal.pay.contractRef', { code: session.contractCode })}
            {session.invoiceCode && ` · ${session.invoiceCode}`}
          </p>
        </div>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
          <p className="text-sm text-fg-muted">
            {f.l(session.label)} · {f.percent(session.percent)}
          </p>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{money(session.amount)}</p>
          <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-fg-muted">{t('portal.doc.net')}</dt>
              <dd className="tabular-nums">{money(session.net)}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-fg-muted">{t('portal.pay.vat')}</dt>
              <dd className="tabular-nums">{money(session.vat)}</dd>
            </div>
            {session.dueDate && (
              <div className="flex justify-between py-2">
                <dt className="text-fg-muted">{t('portal.pay.due')}</dt>
                <dd>
                  <DueDate date={session.dueDate} />
                </dd>
              </div>
            )}
          </dl>
        </section>

        {session.bankTransfer ? (
          <>
            <BankTransfer details={session.bankTransfer} amount={money(session.amount)} />
            {session.availability === 'open' && (
              <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
                <TransferProof token={token} due={session.amount} sent={session.transfer} />
              </section>
            )}
          </>
        ) : processing ? (
          <PortalMessage
            icon={LoaderCircleIcon}
            title={t('portal.pay.processing.title')}
            body={t('portal.pay.processing.body', { ref: checkout.reference })}
          />
        ) : (
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
            <h2 className="text-base font-semibold">{t('portal.pay.card')}</h2>
            <p className="mt-1 text-xs text-fg-subtle">{t('portal.pay.testMode')}</p>
            <fieldset className="mt-4 space-y-2">
              <legend className="sr-only">{t('portal.pay.card')}</legend>
              {(['approved', 'declined'] as const).map((c) => (
                <label
                  key={c}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors',
                    card === c ? 'border-accent bg-primary-soft' : 'border-line hover:bg-surface-2'
                  )}
                >
                  <input
                    type="radio"
                    name="card"
                    value={c}
                    checked={card === c}
                    onChange={() => setCard(c)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  <CreditCardIcon className="size-5 text-fg-muted" aria-hidden />
                  <span className="font-mono">•••• {c === 'approved' ? '4242' : '0002'}</span>
                  <span className="ms-auto text-xs text-fg-subtle">{t(`portal.pay.cards.${c}`)}</span>
                </label>
              ))}
            </fieldset>

            {(failed || requestError) && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm"
              >
                <CircleXIcon className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <div>
                  <p className="font-medium text-danger">{t('portal.pay.failed.title')}</p>
                  <p className="text-fg-muted">{requestError ?? t('portal.pay.failed.body')}</p>
                </div>
              </div>
            )}

            <Button
              variant="primary"
              icon={<LockIcon />}
              loading={pay.isPending}
              onClick={submit}
              className="mt-5 h-12 w-full text-base"
            >
              {failed
                ? t('portal.pay.retry', { amount: money(session.amount) })
                : t('portal.pay.button', { amount: money(session.amount) })}
            </Button>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
