import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * Each language is its own chunk (the two files are ~640 KB together), loaded when it is first needed: the user's
 * language before the first render, the other one when they switch. Both files hold the same keys (check:i18n), so
 * no fallback bundle has to be loaded alongside.
 */
const loaders = {
  en: () => import('./locales/en').then((m) => m.en),
  ar: () => import('./locales/ar').then((m) => m.ar)
};

export async function loadLanguage(language: 'en' | 'ar'): Promise<void> {
  if (i18n.hasResourceBundle(language, 'translation')) return;
  i18n.addResourceBundle(language, 'translation', await loaders[language]());
}

function initialLanguage(): 'en' | 'ar' {
  try {
    const raw = localStorage.getItem('hh.ui');
    if (raw && (JSON.parse(raw) as { language?: string }).language === 'ar') return 'ar';
  } catch {
    /* ignore */
  }
  return 'en';
}

const lng = initialLanguage();
if (typeof document !== 'undefined') {
  document.documentElement.lang = lng;
  document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
}

void i18n.use(initReactI18next).init({
  resources: {},
  partialBundledLanguages: true,
  lng,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
});

/** Resolves once the user's language is loaded; the app renders after it. */
export const i18nReady = loadLanguage(lng);

export { i18n };
