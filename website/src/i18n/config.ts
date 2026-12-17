export const locales = ['en', 'ar'] as const;
export type Locale = (typeof locales)[number];

/** Used when the browser asks for neither language. */
export const defaultLocale: Locale = 'en';

/** The cookie the language switch writes, so `/` opens the language chosen last. */
export const localeCookie = 'apx-locale';

export const isLocale = (value: string | undefined): value is Locale =>
  value !== undefined && (locales as readonly string[]).includes(value);

export const dirOf = (locale: Locale) => (locale === 'ar' ? 'rtl' : 'ltr');

export const otherLocale = (locale: Locale): Locale => (locale === 'ar' ? 'en' : 'ar');

/** A text in both languages. */
export type L = { en: string; ar: string };

export const tr = (text: L, locale: Locale) => text[locale];

/** Numbers in Latin digits in both languages, as UAE business documents use them. */
export const numberFormat = (locale: Locale, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-AE-u-nu-latn' : 'en-AE', options);
