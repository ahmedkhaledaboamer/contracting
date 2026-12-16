import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguagesIcon, LockIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../store';
import { toggleLanguage } from '../../../store/uiSlice';
import { BrandLogo } from '../../../components/layout/BrandMark';
import { useFormat } from '../../../lib/format';
import { LegalFooterLinks } from './LegalTexts';

/**
 * The frame for every customer page: brand header, language switch and a secure-link footer.
 * It has no navigation on purpose. Nothing here leads into the internal app, and it reads no staff session.
 * Always dark, as the brand is designed for it, whatever theme a staff member last chose on this device.
 */
export function PublicLayout({ children, expiresAt }: { children: ReactNode; expiresAt?: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const language = useAppSelector((s) => s.ui.language);

  return (
    <div className="dark min-h-dvh bg-canvas text-fg [color-scheme:dark]">
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-3 px-4">
          <BrandLogo className="h-9" />
          <button
            type="button"
            onClick={() => dispatch(toggleLanguage())}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label={t('portal.switchLanguage')}
          >
            <LanguagesIcon className="size-4" aria-hidden />
            {language === 'en' ? 'العربية' : 'English'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6 sm:py-10">{children}</main>
      <footer className="mx-auto max-w-2xl px-4 pb-10 text-center text-xs text-fg-subtle">
        <p className="inline-flex items-center gap-1.5">
          <LockIcon className="size-3.5" aria-hidden />
          {expiresAt ? t('portal.secureUntil', { date: f.date(expiresAt) }) : t('portal.secure')}
        </p>
        <LegalFooterLinks />
      </footer>
    </div>
  );
}
