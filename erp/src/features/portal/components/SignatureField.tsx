import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlertIcon, PenLineIcon } from 'lucide-react';
import { SignaturePad } from '../../../components/ui/SignaturePad';
import { Button } from '../../../components/ui/Button';
import { cn } from '../../../lib/cn';

export interface SignatureValue {
  signerName: string;
  method: 'drawn' | 'typed';
  /** PNG data URL of the drawn signature; absent when the customer adopted their typed name. */
  signatureData?: string;
}

/**
 * Name, signature and consent for one signing step. Drawing is optional for people who cannot use a pointer:
 * they can adopt their typed name instead. Submitting needs a name, a signature (drawn or typed) and consent.
 */
export function SignatureField({
  initialName,
  name: controlledName,
  onNameChange,
  submitLabel,
  busy,
  disabledReason,
  onSign
}: {
  initialName: string;
  /** Pass with onNameChange to keep the name across pages, so the customer types it once. */
  name?: string;
  onNameChange?: (name: string) => void;
  submitLabel: string;
  busy?: boolean;
  disabledReason?: string;
  onSign: (value: SignatureValue) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [ownName, setOwnName] = useState(initialName);
  const name = controlledName ?? ownName;
  const setName = onNameChange ?? setOwnName;
  const [drawn, setDrawn] = useState<string | undefined>();
  const [typed, setTyped] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const missing = !name.trim()
    ? t('portal.sign.needName')
    : !typed && !drawn
      ? t('portal.sign.needSignature')
      : !agreed
        ? t('portal.sign.needConsent')
        : undefined;

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${id}-name`} className="mb-1.5 block text-sm font-medium">
          {t('portal.sign.fullName')}
        </label>
        <input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className="h-12 w-full rounded-lg border border-line bg-surface-2 px-3.5 text-base outline-none focus:border-accent"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t('portal.sign.signature')}</span>
          <button
            type="button"
            onClick={() => setTyped((v) => !v)}
            className="text-sm font-medium text-accent underline-offset-2 hover:underline"
          >
            {typed ? t('portal.sign.drawInstead') : t('portal.sign.typeInstead')}
          </button>
        </div>
        {typed ? (
          <div className="flex h-36 items-center justify-center rounded-lg border border-line bg-white px-4">
            <span className="truncate font-serif text-3xl italic text-zinc-900">
              {name || t('portal.sign.fullName')}
            </span>
          </div>
        ) : (
          <SignaturePad label={t('portal.sign.padLabel')} onChange={setDrawn} />
        )}
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className={cn('mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]')}
        />
        <span className="text-fg-muted">{t('portal.sign.consent')}</span>
      </label>

      {/* The reason is shown as text, not a tooltip: most customers sign on a phone, where tooltips never appear. */}
      <Button
        variant="primary"
        icon={<PenLineIcon />}
        loading={busy}
        disabled={Boolean(disabledReason ?? missing)}
        onClick={() =>
          onSign({
            signerName: name.trim(),
            method: typed ? 'typed' : 'drawn',
            signatureData: typed ? undefined : drawn
          })
        }
        className="h-12 w-full text-base"
      >
        {submitLabel}
      </Button>
      {/* What is still missing, said plainly: a disabled button alone left customers stuck. */}
      {(disabledReason ?? missing) && (
        <p
          className="flex items-center justify-center gap-1.5 text-center text-sm font-medium text-warning"
          aria-live="polite"
        >
          <CircleAlertIcon className="size-4 shrink-0" aria-hidden />
          {disabledReason ?? missing}
        </p>
      )}
    </div>
  );
}
