import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CircleAlertIcon, CircleCheckBigIcon, ClipboardListIcon } from 'lucide-react';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { PublicLayout } from '../components/PublicLayout';
import { LinkProblemState, PortalLoading, PortalMessage } from '../components/PortalStates';
import { SignatureField } from '../components/SignatureField';
import { LegalConsent } from '../components/LegalTexts';
import { linkProblem, useHandoverSession } from '../api';
import { portalRepository } from '../repository';

export function HandoverSignPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { token = '' } = useParams({ strict: false }) as { token?: string };
  const { data: session, error, isLoading, refetch } = useHandoverSession(token);
  const sign = useCommand(portalRepository.signHandover);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [signedHere, setSignedHere] = useState(false);
  const [acceptLegal, setAcceptLegal] = useState(false);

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

  if (session.signedAt)
    return (
      <PublicLayout expiresAt={session.expiresAt}>
        <PortalMessage
          icon={CircleCheckBigIcon}
          tone="success"
          title={signedHere ? t('portal.handover.done.title') : t('portal.handover.done.alreadyTitle')}
          body={t('portal.handover.done.body', {
            code: session.certificateCode ?? '',
            name: session.signedBy ?? '—',
            date: f.date(session.signedAt),
            end: f.date(session.warrantyEnd)
          })}
        />
      </PublicLayout>
    );

  const rows: [string, string][] = [
    [t('portal.handover.project'), `${session.projectCode} · ${f.l(session.title)}`],
    [t('portal.handover.client'), f.l(session.clientName)],
    [t('portal.handover.address'), f.l(session.address)],
    [t('portal.handover.systems'), session.systems.map((s) => f.l(systemById[s].label)).join(' · ')],
    [t('portal.handover.tests'), `${f.number(session.testsPassed)} / ${f.number(session.testsTotal)}`],
    [t('portal.handover.warrantyStart'), f.date(session.warrantyStart)],
    [t('portal.handover.warrantyEnd'), f.date(session.warrantyEnd)]
  ];

  return (
    <PublicLayout expiresAt={session.expiresAt}>
      <div className="space-y-5">
        <div>
          <p className="text-sm text-fg-muted">{f.l(session.company)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('portal.handover.title')}</h1>
        </div>
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
          <dl className="divide-y divide-line text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
                <dt className="text-fg-muted">{label}</dt>
                <dd className="sm:text-end">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-fg-muted">
            {session.statement ? f.l(session.statement) : t('portal.handover.statement')}
          </p>

          <div className="mt-6 border-t border-line pt-5">
            {session.blockers > 0 ? (
              <PortalMessage
                icon={ClipboardListIcon}
                tone="warning"
                title={t('portal.handover.notReady.title')}
                body={t('portal.handover.notReady.body', { n: f.number(session.blockers) })}
              />
            ) : (
              <>
                {/* The same Terms of Use / Privacy Policy consent as the contract signing page. */}
                {session.consent && session.consent.length > 0 && (
                  <LegalConsent consent={session.consent} checked={acceptLegal} onChange={setAcceptLegal} />
                )}
                <SignatureField
                  initialName={f.l(session.clientName)}
                  submitLabel={t('portal.handover.sign')}
                  busy={sign.isPending}
                  disabledReason={session.consent?.length && !acceptLegal ? t('portal.legal.acceptFirst') : undefined}
                  onSign={(value) => {
                    setSaveError(null);
                    sign.mutate(
                      {
                        token,
                        signerName: value.signerName,
                        signatureData: value.signatureData,
                        userAgent: navigator.userAgent,
                        ...(acceptLegal ? { acceptLegal } : {})
                      },
                      {
                        onSuccess: () => setSignedHere(true),
                        onError: (e) => setSaveError(errorText(t, e, 'portal.sign.saveError'))
                      }
                    );
                  }}
                />
              </>
            )}
            {saveError && (
              <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger">
                <CircleAlertIcon className="size-4 shrink-0" aria-hidden />
                {saveError}
              </p>
            )}
          </div>
        </article>
      </div>
    </PublicLayout>
  );
}
