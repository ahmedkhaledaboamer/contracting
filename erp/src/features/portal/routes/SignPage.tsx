import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleCheckBigIcon,
  CreditCardIcon,
  FileCheckIcon
} from 'lucide-react';
import type { SignSession } from '../../../types/portal';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { PublicLayout } from '../components/PublicLayout';
import { LinkProblemState, PortalLoading, PortalMessage } from '../components/PortalStates';
import { SignatureField, type SignatureValue } from '../components/SignatureField';
import { OtpStep } from '../components/OtpStep';
import { LegalConsent } from '../components/LegalTexts';
import { linkProblem, readPortalSession, savePortalSession, useSignView } from '../api';
import { portalRepository } from '../repository';

/** The content of one page, read-only. Prices and quantities only: costs and margins never reach the customer. */
function PageBody({ session, pageId }: { session: SignSession; pageId: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v);
  const row = (label: string, value: string, strong?: boolean) => (
    <div key={label} className={cn('flex items-baseline justify-between gap-4 py-2', strong && 'font-semibold')}>
      <dt className={strong ? '' : 'text-fg-muted'}>{label}</dt>
      <dd className="text-end tabular-nums">{value}</dd>
    </div>
  );
  const paragraphs = (keys: string[]) => (
    <div className="space-y-2 text-sm text-fg-muted">
      {keys.map((k) => (
        <p key={k}>{t(k, { months: f.number(session.warrantyMonths) })}</p>
      ))}
    </div>
  );

  switch (pageId) {
    case 'q-price':
      return (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">{t('portal.doc.quotationIntro', { code: session.quotationCode })}</p>
          <dl className="divide-y divide-line text-sm">
            {session.lines.map((l) => row(f.l(systemById[l.system].label), money(l.amount)))}
          </dl>
          <dl className="divide-y divide-line rounded-xl border border-line bg-surface-2/50 px-4 text-sm">
            {row(t('portal.doc.net'), money(session.net))}
            {row(t('portal.doc.vat', { rate: f.number(session.vatRate) }), money(session.vat))}
            {row(t('portal.doc.total'), money(session.total), true)}
          </dl>
        </div>
      );
    case 'q-scope':
      return (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">{t('portal.doc.scopeIntro')}</p>
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {session.scope.map((s, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate">{f.l(s.name)}</span>
                  <span className="text-xs text-fg-subtle">{f.l(systemById[s.system].label)}</span>
                </span>
                <span className="shrink-0 tabular-nums text-fg-muted">× {f.number(s.qty)}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    case 'q-validity':
      // The default quotation-terms template (Settings › Templates), else the built-in text.
      return session.quotationTerms ? (
        <div className="space-y-2 text-sm text-fg-muted">
          {session.quotationTerms.map((line, i) => (
            <p key={i}>{f.l(line)}</p>
          ))}
        </div>
      ) : (
        paragraphs(['portal.doc.validity1', 'portal.doc.validity2', 'portal.doc.validity3'])
      );
    case 'c-parties':
      return (
        <dl className="divide-y divide-line text-sm">
          {row(t('portal.doc.provider'), f.l(session.company))}
          {row(t('portal.doc.customer'), f.l(session.clientName))}
          {row(t('portal.doc.project'), f.l(session.title))}
          {row(t('portal.doc.contractValue'), money(session.total))}
        </dl>
      );
    case 'c-payment':
      return (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">{t('portal.doc.paymentIntro')}</p>
          <ol className="divide-y divide-line rounded-xl border border-line text-sm">
            {session.installments.map((m, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="me-2 text-fg-subtle tabular-nums">{f.number(i + 1)}.</span>
                  {f.l(m.label)} · {f.percent(m.percent)}
                </span>
                <span className="font-medium tabular-nums">{money(m.amount)}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-fg-subtle">{t('portal.doc.paymentNote')}</p>
        </div>
      );
    case 'c-obligations':
      return paragraphs(['portal.doc.obligations1', 'portal.doc.obligations2', 'portal.doc.obligations3']);
    case 'c-terms':
      return (
        <ol className="list-decimal space-y-2 ps-5 text-sm text-fg-muted">
          {session.terms
            ? session.terms.map((line, i) => <li key={i}>{f.l(line)}</li>)
            : (['t1', 't2', 't3', 't4'] as const).map((k) => <li key={k}>{t(`portal.doc.terms.${k}`)}</li>)}
        </ol>
      );
    case 'c-warranty':
      return paragraphs(['portal.doc.warranty1', 'portal.doc.warranty2']);
    default:
      return null;
  }
}

/** Company, document set, customer, amounts and installments: what the customer is agreeing to, at a glance. */
function DocumentHeader({ session }: { session: SignSession }) {
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v);
  return (
    <header className="space-y-4">
      <div>
        <p className="text-sm text-fg-muted">
          {f.l(session.company)} · {t('portal.sign.for', { name: f.l(session.clientName) })}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{f.l(session.title)}</h1>
        <p className="mt-1 text-sm text-fg-muted">
          {t('portal.sign.documents', {
            quotation: `${session.quotationCode} v${f.number(session.quotationVersion)}`,
            contract: `${session.contractCode} v${f.number(session.contractVersion)}`
          })}
        </p>
      </div>
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line text-center">
        {[
          [t('portal.doc.net'), money(session.net)],
          [t('portal.doc.vat', { rate: f.number(session.vatRate) }), money(session.vat)],
          [t('portal.doc.total'), money(session.total)]
        ].map(([label, value]) => (
          <div key={label} className="bg-surface px-2 py-2.5">
            <dt className="text-[11px] text-fg-subtle">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <details className="rounded-xl border border-line bg-surface px-4 py-2 text-sm">
        <summary className="cursor-pointer py-1 font-medium">{t('portal.sign.schedule')}</summary>
        <ol className="mt-1 divide-y divide-line">
          {session.installments.map((m, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span className="text-fg-muted">
                {f.l(m.label)} · {f.percent(m.percent)}
              </span>
              <span className="tabular-nums">{money(m.amount)}</span>
            </li>
          ))}
        </ol>
      </details>
    </header>
  );
}

/** Read-only record of the signed set: who signed each page, when, and which version. */
function SignedSummary({ session, justCompleted }: { session: SignSession; justCompleted: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <div className="space-y-5">
      <PortalMessage
        icon={justCompleted ? CircleCheckBigIcon : FileCheckIcon}
        tone="success"
        title={justCompleted ? t('portal.signDone.title') : t('portal.signDone.alreadyTitle')}
        body={t('portal.signDone.body', {
          code: session.contractCode,
          n: f.number(session.pages.length),
          date: session.completedAt ? f.date(session.completedAt) : ''
        })}
      >
        {session.payToken && (
          <Link
            to="/pay/$token"
            params={{ token: session.payToken }}
            className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-base font-medium text-primary-fg hover:bg-primary-hover"
          >
            <CreditCardIcon className="size-5" aria-hidden />
            {t('portal.signDone.pay', {
              amount: f.money(session.installments[0]?.amount ?? 0)
            })}
          </Link>
        )}
      </PortalMessage>
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="mb-3 text-base font-semibold">{t('portal.signDone.record')}</h2>
        <ul className="divide-y divide-line text-sm">
          {session.pages.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate">{f.l(p.label)}</span>
                <span className="text-xs text-fg-subtle">
                  {t(`portal.doc.kind.${p.document}`)} · {t('portal.doc.version', { n: f.number(p.version ?? 1) })}
                </span>
              </span>
              <span className="shrink-0 text-end text-xs text-fg-muted">
                {p.signedBy}
                <span className="block">{p.signedAt ? f.date(p.signedAt) : ''}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function SignPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { token = '' } = useParams({ strict: false }) as { token?: string };
  // The code session lives in sessionStorage; reading it each render picks up a newly verified or dropped one.
  const [, refresh] = useReducer((x: number) => x + 1, 0);
  const session = readPortalSession(token);
  const { data: view, error, isLoading, refetch } = useSignView(token, session);
  const sign = useCommand(portalRepository.signPage);
  const complete = useCommand(portalRepository.completeSigning);
  const [picked, setPicked] = useState<string | null>(null);
  /** Undefined until the customer edits it: until then the name on the contract is used. */
  const [signer, setSigner] = useState<string | undefined>();
  const [paused, setPaused] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; retry: () => void } | null>(null);
  /** The portal Terms of Use / Privacy Policy, when the session asks for them (absent until the company sets them). */
  const [acceptLegal, setAcceptLegal] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const pages = view?.step === 'document' ? view.session.pages : [];
  const signedCount = pages.filter((p) => p.signedAt).length;
  const allSigned = pages.length > 0 && signedCount === pages.length;
  const firstOpen = pages.findIndex((p) => !p.signedAt);
  // Resume where the customer stopped: the first page still to sign, unless they picked another one.
  const index = Math.max(
    0,
    picked ? pages.findIndex((p) => p.id === picked) : firstOpen === -1 ? pages.length - 1 : firstOpen
  );
  const page = pages[index];

  // Move focus to the page title whenever the page changes, so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [page?.id]);

  if (isLoading)
    return (
      <PublicLayout>
        <PortalLoading />
      </PublicLayout>
    );
  if (error || !view)
    return (
      <PublicLayout>
        <LinkProblemState problem={linkProblem(error)} onRetry={() => void refetch()} />
      </PublicLayout>
    );

  if (view.step === 'otp')
    return (
      <PublicLayout expiresAt={view.expiresAt}>
        <OtpStep
          token={token}
          company={view.company}
          otp={view.otp}
          onVerified={(next) => {
            savePortalSession(token, next);
            refresh();
          }}
        />
      </PublicLayout>
    );

  const s = view.session;
  if (s.status === 'completed' && !picked)
    return (
      <PublicLayout expiresAt={s.expiresAt}>
        <SignedSummary session={s} justCompleted={justCompleted} />
      </PublicLayout>
    );

  const go = (i: number) => {
    moved.current = true;
    setPicked(pages[i].id);
    setPaused(false);
    setSaveError(null);
  };

  const signPage = (value: SignatureValue) => {
    setSigner(value.signerName);
    setSaveError(null);
    const attempt = () =>
      sign.mutate(
        {
          token,
          session,
          pageId: page.id,
          ...value,
          userAgent: navigator.userAgent,
          ...(acceptLegal ? { acceptLegal } : {})
        },
        {
          onSuccess: (next) => {
            const done = next.pages.filter((p) => p.signedAt).length;
            setAnnouncement(
              t('portal.sign.announce', {
                n: f.number(index + 1),
                done: f.number(done),
                total: f.number(next.pages.length)
              })
            );
            const nextOpen = next.pages.findIndex((p) => !p.signedAt);
            moved.current = true;
            // No success toast: on a phone it would cover the signature pad of the next page.
            setPicked(nextOpen === -1 ? next.pages[next.pages.length - 1].id : next.pages[nextOpen].id);
          },
          onError: (e) => setSaveError({ message: errorText(t, e, 'portal.sign.saveError'), retry: attempt })
        }
      );
    attempt();
  };

  const finish = () =>
    complete.mutate(
      { token, session },
      {
        onSuccess: () => {
          setJustCompleted(true);
          setPicked(null);
          window.scrollTo({ top: 0 });
        },
        onError: (e) => setSaveError({ message: errorText(t, e, 'portal.sign.saveError'), retry: finish })
      }
    );

  return (
    <PublicLayout expiresAt={s.expiresAt}>
      <div className="space-y-5">
        <p className="sr-only" aria-live="polite" role="status">
          {announcement}
        </p>
        <DocumentHeader session={s} />

        <div>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium">
              {t('portal.sign.pageOf', { n: f.number(index + 1), total: f.number(pages.length) })}
            </span>
            <span className="text-fg-muted">
              {t('portal.sign.signedCount', { n: f.number(signedCount), total: f.number(pages.length) })}
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={pages.length}
            aria-valuenow={signedCount}
            aria-label={t('portal.sign.progress')}
          >
            <div
              className="h-full rounded-full bg-highlight transition-[width]"
              style={{ width: `${(signedCount / pages.length) * 100}%` }}
            />
          </div>

          <nav aria-label={t('portal.sign.pages')} className="mt-3 space-y-2">
            {(['quotation', 'contract'] as const).map((d) => (
              <div key={d}>
                <p className="mb-1 text-xs font-medium text-fg-subtle">
                  {t(`portal.doc.kind.${d}`)} · {d === 'quotation' ? s.quotationCode : s.contractCode}
                </p>
                <ol className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                  {pages.map((p, i) =>
                    p.document !== d ? null : (
                      <li key={p.id} className="shrink-0">
                        <button
                          type="button"
                          onClick={() => go(i)}
                          aria-current={i === index ? 'step' : undefined}
                          className={cn(
                            'inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                            i === index ? 'border-accent text-fg' : 'border-line text-fg-muted hover:bg-surface-2',
                            p.signedAt && 'bg-success-soft'
                          )}
                        >
                          {p.signedAt ? (
                            <CheckIcon className="size-3.5 text-success" aria-hidden />
                          ) : (
                            <span className="tabular-nums text-fg-subtle">{f.number(i + 1)}</span>
                          )}
                          {f.l(p.label)}
                          <span className="sr-only">
                            {' '}
                            {p.signedAt ? t('portal.sign.statusSigned') : t('portal.sign.statusOpen')}
                          </span>
                        </button>
                      </li>
                    )
                  )}
                </ol>
              </div>
            ))}
          </nav>
        </div>

        <article className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-fg-subtle">{t(`portal.doc.kind.${page.document}`)}</p>
              <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
                {f.l(page.label)}
              </h2>
            </div>
            <span
              className={cn(
                'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                page.signedAt ? 'bg-success-soft text-success' : 'bg-surface-2 text-fg-muted'
              )}
            >
              {page.signedAt ? t('portal.sign.statusSignedTitle') : t('portal.sign.statusOpenTitle')}
            </span>
          </div>
          <PageBody session={s} pageId={page.id} />

          <div className="mt-6 border-t border-line pt-5">
            {page.signedAt ? (
              <p className="flex items-center gap-2 text-sm text-success">
                <CircleCheckBigIcon className="size-4" aria-hidden />
                {t('portal.sign.pageSigned', { name: page.signedBy ?? '—', date: f.date(page.signedAt) })}
              </p>
            ) : s.status === 'completed' ? null : (
              <>
                {s.consent && s.consent.length > 0 && (
                  <LegalConsent consent={s.consent} checked={acceptLegal} onChange={setAcceptLegal} />
                )}
                <SignatureField
                  key={page.id}
                  initialName=""
                  name={signer ?? f.l(s.clientName)}
                  onNameChange={setSigner}
                  submitLabel={t('portal.sign.signPage', { n: f.number(index + 1), total: f.number(pages.length) })}
                  busy={sign.isPending}
                  onSign={signPage}
                  disabledReason={s.consent?.length && !acceptLegal ? t('portal.legal.acceptFirst') : undefined}
                />
              </>
            )}
            {saveError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm"
              >
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-fg">{saveError.message}</p>
                  <button
                    type="button"
                    onClick={saveError.retry}
                    className="mt-1 font-medium text-accent underline-offset-2 hover:underline"
                  >
                    {t('portal.error.retry')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </article>

        <div className="flex items-center justify-between gap-3">
          <Button
            icon={<ArrowLeftIcon className="rtl:rotate-180" />}
            disabled={index === 0}
            onClick={() => go(index - 1)}
            className="h-11"
          >
            {t('portal.sign.previous')}
          </Button>
          <Button disabled={index >= pages.length - 1} onClick={() => go(index + 1)} className="h-11">
            {t('portal.sign.next')}
            <ArrowRightIcon className="rtl:rotate-180" />
          </Button>
        </div>

        {s.status === 'pending' && (
          <section className="space-y-2 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <Button
              variant="primary"
              icon={<FileCheckIcon />}
              loading={complete.isPending}
              disabled={!allSigned}
              onClick={finish}
              className="h-12 w-full text-base"
            >
              {t('portal.sign.complete')}
            </Button>
            <p className="text-center text-xs text-fg-subtle" aria-live="polite">
              {allSigned
                ? t('portal.sign.completeReady')
                : t('portal.sign.completeHint', { n: f.number(pages.length - signedCount) })}
            </p>
            {!allSigned && firstOpen !== -1 && firstOpen !== index && (
              <Button variant="ghost" onClick={() => go(firstOpen)} className="h-11 w-full">
                {t('portal.sign.goToUnsigned', { n: f.number(firstOpen + 1) })}
              </Button>
            )}
          </section>
        )}

        {s.status === 'pending' && !allSigned && (
          <div className="rounded-xl border border-line bg-surface-2/50 p-4 text-sm">
            {paused ? (
              <p role="status">{t('portal.sign.resumeNote', { date: f.date(s.expiresAt) })}</p>
            ) : (
              <button
                type="button"
                onClick={() => setPaused(true)}
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                {t('portal.sign.later')}
              </button>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
