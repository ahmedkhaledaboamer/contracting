import { useTranslation } from 'react-i18next';
import { MenuIcon, SearchIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { setCommandOpen, setMobileNav, toggleLanguage } from '../../store/uiSlice';
import { Breadcrumbs } from './Breadcrumbs';
import { QuickCreateMenu } from './QuickCreateMenu';
import { NotificationsPopover } from './NotificationsPopover';
import { ThemeMenu } from './ThemeMenu';
import { UserMenu } from './UserMenu';

export function Topbar() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const language = useAppSelector((s) => s.ui.language);
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/70 px-3 backdrop-blur-xl sm:px-5">
      <button
        type="button"
        onClick={() => dispatch(setMobileNav(true))}
        aria-label={t('nav.openMenu')}
        className="flex size-9 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2 lg:hidden"
      >
        <MenuIcon className="size-5" />
      </button>

      <div className="hidden min-w-0 flex-1 md:block">
        <Breadcrumbs />
      </div>
      <div className="flex-1 md:hidden" />

      <button
        type="button"
        onClick={() => dispatch(setCommandOpen(true))}
        className="hidden h-8 w-64 items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-2.5 text-[13px] text-fg-subtle transition-colors hover:border-line-strong hover:bg-surface-2 md:flex xl:w-72"
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 truncate text-start">{t('search.placeholder')}</span>
        <kbd className="rounded border border-line bg-surface px-1.5 font-sans text-[10px] font-medium text-fg-subtle">
          {isMac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => dispatch(setCommandOpen(true))}
        aria-label={t('search.open')}
        className="flex size-9 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2 md:hidden"
      >
        <SearchIcon className="size-[18px]" />
      </button>

      <QuickCreateMenu />
      <NotificationsPopover />
      <button
        type="button"
        onClick={() => dispatch(toggleLanguage())}
        aria-label={t('language.switch')}
        className="flex size-9 items-center justify-center rounded-lg text-[13px] font-semibold text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
      >
        {language === 'en' ? 'ع' : 'EN'}
      </button>
      <ThemeMenu />
      <div className="mx-1 hidden h-6 w-px bg-line sm:block" />
      <UserMenu />
    </header>
  );
}
