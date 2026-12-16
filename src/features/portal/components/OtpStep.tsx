import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquareTextIcon, ShieldCheckIcon } from 'lucide-react';
import type { L } from '../../../types/domain';
import type { OtpView } from '../../../types/portal';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { otpCodeSchema } from '../schemas';
import { portalRepository } from '../repository';

/**
 * The optional SMS code before the documents open. The code is single-use with a limited number of tries;
 * re-sends are limited too. With the mock API the code is shown on screen, since no SMS is really sent.
 */
export function OtpStep({
  token,
  company,
  otp,
  onVerified
}: {
  token: string;
  company: L;
  otp: OtpView;
  onVerified: (session: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const id = useId();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = useCommand(portalRepository.sendOtp);
  const verify = useCommand(portalRepository.verifyOtp, (value: string) => ({ token, code: value }));
  const sent = Boolean(otp.sentAt);
  const locked = sent && otp.attemptsLeft <= 0;

  const submit = () => {
    const parsed = otpCodeSchema.safeParse({ code });
    if (!parsed.success) {
      setError(t('portal.otp.format'));
      return;
    }
    setError(null);
    verify.mutate(code, {
      onSuccess: ({ session }) => onVerified(session),
      onError: (e) => {
        setCode('');
        setError(errorText(t, e, 'portal.error.body'));
      }
    });
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 text-center shadow-card sm:p-8">
      <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-primary-soft text-accent">
        <ShieldCheckIcon className="size-7" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold tracking-tight">{t('portal.otp.title')}</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm text-fg-muted">
        {otp.maskedEmail
          ? t('portal.otp.bodyEmail', { company: f.l(company), email: otp.maskedEmail })
          : t('portal.otp.body', { company: f.l(company), phone: otp.maskedPhone ?? '' })}
      </p>

      {!sent ? (
        <Button
          variant="primary"
          icon={<MessageSquareTextIcon />}
          loading={send.isPending}
          onClick={() => send.mutate({ token }, { onError: (e) => setError(errorText(t, e, 'portal.error.body')) })}
          className="mx-auto mt-6 h-12 w-full max-w-xs text-base"
        >
          {t('portal.otp.send')}
        </Button>
      ) : (
        <form
          className="mx-auto mt-6 max-w-xs space-y-3 text-start"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor={`${id}-code`} className="block text-sm font-medium">
            {t('portal.otp.label')}
          </label>
          <input
            id={`${id}-code`}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            disabled={locked}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-help`}
            className="h-14 w-full rounded-lg border border-line bg-surface-2 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-accent disabled:opacity-50"
          />
          <p id={`${id}-help`} aria-live="polite" className="min-h-5 text-center text-xs">
            {error ? (
              <span className="text-danger">{error}</span>
            ) : (
              <span className="text-fg-subtle">{t('portal.otp.attempts', { n: f.number(otp.attemptsLeft) })}</span>
            )}
          </p>
          <Button
            type="submit"
            variant="primary"
            loading={verify.isPending}
            disabled={locked || code.length !== 6}
            className="h-12 w-full text-base"
          >
            {t('portal.otp.verify')}
          </Button>
          <Button
            variant="ghost"
            loading={send.isPending}
            disabled={otp.resendsLeft <= 0}
            onClick={() => {
              setError(null);
              send.mutate({ token }, { onError: (e) => setError(errorText(t, e, 'portal.error.body')) });
            }}
            className="h-11 w-full"
          >
            {otp.resendsLeft > 0 ? t('portal.otp.resend', { n: f.number(otp.resendsLeft) }) : t('portal.otp.noResends')}
          </Button>
        </form>
      )}

      {otp.demoCode && (
        <p className="mx-auto mt-5 max-w-xs rounded-lg border border-dashed border-line px-3 py-2 text-xs text-fg-muted">
          {t('portal.otp.demo', { code: otp.demoCode })}
        </p>
      )}
    </section>
  );
}
