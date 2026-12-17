import { z } from 'zod';

/**
 * Shared Zod building blocks for forms. Every message is a translation key; a key may carry one value after
 * a `|`, such as `validation.min|5`, which the form passes to the translation as `{{n}}`.
 *
 * Form inputs hold text, so number fields parse the text here and the schema output is already a number.
 */

z.config({
  customError: (issue) => {
    if (issue.code === 'invalid_format' && issue.format === 'email') return 'validation.email';
    if (issue.code === 'too_small' && issue.origin === 'string') return 'validation.required';
    if (issue.code === 'invalid_type') return 'validation.required';
    return 'validation.invalid';
  }
});

export const withValue = (key: string, value: number | string) => `${key}|${value}`;

/** Required text, trimmed. */
export const text = () => z.string().trim().min(1, 'validation.required');

/** Optional text, trimmed. */
export const optionalText = () => z.string().trim();

/** Text of at least `min` characters. */
export const minText = (min: number) => z.string().trim().min(min, withValue('validation.minLength', min));

/** A choice from a select. */
export const choice = <T extends string = string>() =>
  z.string().min(1, 'validation.required') as unknown as z.ZodType<T, string>;

/** Values picked in a `multiselect` field: at least `min` (default one), each a non-empty option value. */
export const choices = <T extends string = string>(min = 1) =>
  z
    .array(z.string().min(1))
    .min(min, min === 1 ? 'validation.chooseOne' : withValue('validation.chooseMin', min)) as unknown as z.ZodType<
    T[],
    string[]
  >;

export const email = () => z.string().trim().email('validation.email');
export const optionalEmail = () => z.union([z.literal(''), z.string().trim().email('validation.email')]);
export const phone = () =>
  z
    .string()
    .trim()
    .regex(/^\+?[0-9\s]{8,16}$/, 'validation.phone');

/** A calendar date as yyyy-mm-dd. */
export const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'validation.date');

interface NumberRules {
  min?: number;
  max?: number;
  integer?: boolean;
}

/** Text from a number input, parsed and checked. */
export function numberText({ min, max, integer }: NumberRules = {}) {
  let n = z.number({ error: 'validation.number' });
  if (integer) n = n.int('validation.wholeNumber');
  if (min !== undefined) n = n.min(min, withValue('validation.min', min));
  if (max !== undefined) n = n.max(max, withValue('validation.max', max));
  return z
    .string()
    .trim()
    .min(1, 'validation.required')
    .transform((v) => Number(v))
    .pipe(n);
}

/** Money: at least `min`, which defaults to more than zero. */
export const amount = (min = 0.01) => numberText({ min });

/** A count of things: a whole number from `min`. */
export const quantity = (min = 1, max?: number) => numberText({ min, max, integer: true });

/** A percentage, from 0 to `max`. */
export const percent = (max = 100) => numberText({ min: 0, max });

/** Translates a form error message, including any value carried after `|`. */
export function errorText(t: (key: string, options?: Record<string, unknown>) => string, message: unknown): string {
  if (typeof message !== 'string' || !message) return '';
  const [key, value] = message.split('|');
  return t(key, { n: value, defaultValue: key });
}
