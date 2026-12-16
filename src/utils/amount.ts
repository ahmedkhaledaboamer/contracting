/** Decimal places an AED amount allows (fils). */
export const AMOUNT_DECIMALS = 2;

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function toLatinDigit(char: string): string {
  const arabic = ARABIC_DIGITS.indexOf(char);
  if (arabic >= 0) return String(arabic);
  const persian = PERSIAN_DIGITS.indexOf(char);
  return persian >= 0 ? String(persian) : char;
}

/** Maps Arabic digits and separators to plain ones and drops grouping, so pasted figures still work. */
function normalize(raw: string): string {
  return [...raw]
    .map(toLatinDigit)
    .join('')
    .replace(/٫/g, '.')
    .replace(/[,٬\s]/g, '');
}

/**
 * Returns the plain numeric text for an amount, or null if it is not one.
 * Only digits and a single decimal point pass, so signs and exponents such as `1e5` or `-5` are refused.
 */
export function parseAmount(raw: string, decimals = 2): string | null {
  const text = normalize(raw);
  const pattern = decimals > 0 ? new RegExp(`^\\d*(\\.\\d{0,${decimals}})?$`) : /^\d*$/;
  return pattern.test(text) ? text : null;
}
