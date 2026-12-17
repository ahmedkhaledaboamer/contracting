/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits as Latin digits. */
const toLatinDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (d) => String((d.charCodeAt(0) - (d >= '۰' ? 0x06f0 : 0x0660)) % 10));

/** A query that looks like (part of) a phone number: digits with optional + ( ) - . and spaces. */
const PHONE_QUERY = /^[+\d\s().-]+$/;

/**
 * Whether `text` matches the search `query`: case-insensitive text match, and, for a query that looks like a phone
 * number, a match on the digits alone, so "050 123 4567", "0501234567" and "+971 50 123 4567" find each other.
 */
export function matchesSearch(text: string, query: string): boolean {
  const q = toLatinDigits(query.trim().toLowerCase());
  if (!q) return true;
  const haystack = toLatinDigits(text.toLowerCase());
  if (haystack.includes(q)) return true;
  if (!PHONE_QUERY.test(q)) return false;
  // A local number starts with a trunk 0 that the international form (+971 …) drops.
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < 3) return false;
  // Several numbers in one text (a client's contacts) are separated by | so their digits never run together.
  return haystack.split('|').some((part) => part.replace(/\D/g, '').includes(digits));
}

/** What a client is also found by besides its name: its code and every contact's name and phone, | separated. */
export function clientSearchText(
  client: { code: string; contacts?: { name: { en: string; ar: string }; phone: string }[] } | undefined
): string {
  if (!client) return '';
  return [client.code, ...(client.contacts ?? []).flatMap((c) => [c.phone, c.name.en, c.name.ar])].join(' | ');
}
