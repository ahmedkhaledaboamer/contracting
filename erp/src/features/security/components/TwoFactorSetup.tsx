import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { apiConfig } from '../../../lib/api/config';
import { TOTP_STEP_SECONDS, totp } from '../totp';

/** The demo code is shown only with the mock API or in development, never against a real backend. */
const SHOW_DEMO_CODE = apiConfig.useMocks || import.meta.env.DEV;

/** The current code for a secret, recomputed every second (demo aid only). */
function useDemoCode(secret: string) {
  const [state, setState] = useState<{ code: string; secondsLeft: number } | null>(null);
  useEffect(() => {
    if (!SHOW_DEMO_CODE) return;
    let active = true;
    const tick = () =>
      void totp(secret).then((code) => {
        const secondsLeft = TOTP_STEP_SECONDS - (Math.floor(Date.now() / 1000) % TOTP_STEP_SECONDS);
        if (active) setState({ code, secondsLeft });
      });
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [secret]);
  return state;
}

/** Step 1 of 2FA set-up: scan the QR code (or type the key), then prove it works with a code. */
export function TwoFactorSetupForm({
  secret,
  uri,
  submitting,
  error,
  onSubmit
}: {
  secret: string;
  uri: string;
  submitting: boolean;
  error?: string;
  onSubmit: (code: string) => void;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const demo = useDemoCode(secret);
  const qr = useMemo(() => {
    const image = qrcode(0, 'M');
    image.addData(uri);
    image.make();
    return image.createDataURL(5, 2);
  }, [uri]);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(code.trim());
      }}
    >
      <ol className="list-decimal space-y-1 ps-5 text-sm text-fg-muted">
        <li>{t('security.2fa.stepScan')}</li>
        <li>{t('security.2fa.stepCode')}</li>
      </ol>
      <img src={qr} alt={t('security.2fa.qrAlt')} className="mx-auto size-44 rounded-lg bg-white p-2" />
      <div>
        <p className="text-xs text-fg-subtle">{t('security.2fa.manualKey')}</p>
        <p className="break-all rounded bg-surface-2 p-2 font-mono text-xs" data-testid="totp-secret">
          {secret.replace(/(.{4})/g, '$1 ').trim()}
        </p>
      </div>
      {demo && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning">
          <span className="flex items-center gap-2">
            <Badge tone="warning">{t('user.demo')}</Badge>
            {t('security.2fa.demoCurrent')}
          </span>
          <span className="font-mono text-base font-semibold tabular-nums" aria-live="off">
            {demo.code} · {t('security.2fa.secondsLeft', { value: demo.secondsLeft })}
          </span>
        </div>
      )}
      <Field label={t('security.2fa.code')} htmlFor="enrol-2fa-code" error={error}>
        <Input
          id="enrol-2fa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </Field>
      <Button
        type="submit"
        variant="primary"
        className="w-full"
        loading={submitting}
        disabled={!/^\d{6}$/.test(code.trim())}
      >
        {t('security.2fa.enable')}
      </Button>
    </form>
  );
}

/** Step 2: the recovery codes, shown once. */
export function RecoveryCodesPanel({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t('security.2fa.codesOnce')}</p>
      <ul
        aria-label={t('security.2fa.recoveryCodes')}
        className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface-2 p-3 font-mono text-sm"
      >
        {codes.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <Button variant="primary" className="w-full" onClick={onDone}>
        {t('security.2fa.savedCodes')}
      </Button>
    </div>
  );
}
