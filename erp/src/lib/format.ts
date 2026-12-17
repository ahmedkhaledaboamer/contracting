import { useMemo } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { arEG, enUS } from 'date-fns/locale';
import type { L } from '../types/domain';
import { useAppSelector } from '../store';

export interface Formatter {
  locale: string;
  isRtl: boolean;
  l: (v: L | undefined) => string;
  number: (n: number, opts?: Intl.NumberFormatOptions) => string;
  /** Formats an amount in UAE dirham (AED in English, د.إ in Arabic). */
  money: (n: number, opts?: { compact?: boolean; decimals?: number }) => string;
  percent: (n: number, digits?: number) => string;
  date: (iso: string, style?: 'short' | 'medium' | 'month') => string;
  dateWith: (value: string | Date, options: Intl.DateTimeFormatOptions) => string;
  time: (value: string | Date) => string;
  relative: (iso: string) => string;
}

/** Locale-aware formatting for numbers, money (AED), dates and bilingual strings. */
export function useFormat(): Formatter {
  const language = useAppSelector((s) => s.ui.language);
  const digits = useAppSelector((s) => s.ui.digits);

  return useMemo(() => {
    const locale =
      language === 'ar'
        ? digits === 'arab'
          ? 'ar-EG'
          : 'ar-EG-u-nu-latn'
        : digits === 'arab'
          ? 'en-US-u-nu-arab'
          : 'en-US';
    const number = (n: number, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, opts).format(n);
    return {
      locale,
      isRtl: language === 'ar',
      l: (v: L | undefined) => v?.[language] ?? '',
      number,
      money: (n, opts = {}) => {
        // ACC-09: the fils show whenever there are any.
        const decimals = opts.decimals ?? (opts.compact || Math.abs(n - Math.round(n)) < 0.005 ? 0 : 2);
        return new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: 'AED',
          notation: opts.compact ? 'compact' : 'standard',
          minimumFractionDigits: decimals,
          maximumFractionDigits: opts.compact ? 1 : decimals
        }).format(n);
      },
      percent: (n, d = 0) => number(n / 100, { style: 'percent', maximumFractionDigits: d }),
      date: (iso, style = 'medium') => {
        const options: Intl.DateTimeFormatOptions =
          style === 'short'
            ? { day: 'numeric', month: 'short' }
            : style === 'month'
              ? { month: 'short' }
              : { day: 'numeric', month: 'short', year: 'numeric' };
        return new Intl.DateTimeFormat(locale, options).format(new Date(iso));
      },
      dateWith: (value, options) =>
        new Intl.DateTimeFormat(locale, options).format(typeof value === 'string' ? new Date(value) : value),
      time: (value) =>
        new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(
          typeof value === 'string' ? new Date(value) : value
        ),
      relative: (iso) =>
        formatDistanceToNowStrict(new Date(iso), { addSuffix: true, locale: language === 'ar' ? arEG : enUS })
    };
  }, [language, digits]);
}
