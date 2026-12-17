import type { Locale } from './config';
import ar from './dictionaries/ar';
import en, { type Dictionary } from './dictionaries/en';

const dictionaries: Record<Locale, Dictionary> = { en, ar };

/** The interface text of a language. Read on the server; client components get the part they need as props. */
export const getDictionary = (locale: Locale): Dictionary => dictionaries[locale];

export type { Dictionary };
