import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../../lib/format';
import { Dialog } from '../../../components/ui/Dialog';
import type { PortalLegal } from '../../settings/legalTexts';
import type { SignSession } from '../../../types/portal';
import { usePortalLegal } from '../api';

type Which = 'terms' | 'privacy';

/** One text in a dialog, in the page language. */
function LegalDialog({ legal, which, onClose }: { legal: PortalLegal; which: Which | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const text = which ? legal[which] : undefined;
  return (
    <Dialog
      open={Boolean(text)}
      onClose={onClose}
      size="lg"
      title={which ? t(`portal.legal.${which}`) : ''}
      description={text ? t('portal.legal.version', { n: f.number(text.version) }) : undefined}
    >
      <div className="max-h-[60vh] overflow-y-auto whitespace-pre-line text-sm text-fg-muted">
        {text ? f.l(text.text) : null}
      </div>
    </Dialog>
  );
}

/** The links in the portal footer; nothing while no text is set. */
export function LegalFooterLinks() {
  const { t } = useTranslation();
  const { data } = usePortalLegal();
  const [open, setOpen] = useState<Which | null>(null);
  const available = (['terms', 'privacy'] as const).filter((k) => data?.[k]);
  if (!data || available.length === 0) return null;
  return (
    <>
      <span className="mt-2 flex items-center justify-center gap-4">
        {available.map((k) => (
          <button key={k} type="button" className="underline-offset-2 hover:underline" onClick={() => setOpen(k)}>
            {t(`portal.legal.${k}`)}
          </button>
        ))}
      </span>
      <LegalDialog legal={data} which={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * The consent asked on the signing page when the session lists texts the customer has not accepted yet; the
 * accepted versions are recorded with the first page signed.
 */
export function LegalConsent({
  consent,
  checked,
  onChange
}: {
  consent: NonNullable<SignSession['consent']>;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation();
  const { data } = usePortalLegal();
  const [open, setOpen] = useState<Which | null>(null);
  const which = consent.map((c) => (c.kind === 'portalTerms' ? 'terms' : 'privacy') as Which);
  return (
    <div className="mb-4 space-y-2 rounded-xl border border-line bg-surface-2 p-3 text-sm">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]"
        />
        <span className="text-fg-muted">{t('portal.legal.accept')}</span>
      </label>
      <span className="flex flex-wrap gap-4 ps-8">
        {which.map((k) => (
          <button
            key={k}
            type="button"
            className="text-accent underline-offset-2 hover:underline"
            onClick={() => setOpen(k)}
          >
            {t(`portal.legal.read.${k}`)}
          </button>
        ))}
      </span>
      {data && <LegalDialog legal={data} which={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
