import { useEffect } from 'react';
import { useAppSelector } from '../../store';
import { i18n, loadLanguage } from '../../lib/i18n';

/** Applies theme (light / dark / system), language and text direction to the document. */
export function PreferencesSync() {
  const theme = useAppSelector((s) => s.ui.theme);
  const language = useAppSelector((s) => s.ui.language);

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
    };
    apply();
    if (theme !== 'system') return undefined;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    // The other language's texts are downloaded on the first switch, then applied.
    if (i18n.language !== language) void loadLanguage(language).then(() => i18n.changeLanguage(language));
  }, [language]);

  return null;
}
