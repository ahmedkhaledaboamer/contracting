/**
 * FIN-10: manual WhatsApp sharing only. A wa.me link opens the client's conversation with the prepared text; the
 * member of staff presses send. No WhatsApp API, no automatic sending, no delivery claim.
 */

/** The number as wa.me expects it: digits only, with the country code (UAE local numbers get 971). */
export function whatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `971${digits.slice(1)}`;
  return digits;
}

/** The link that opens the conversation with the text ready to send, or null without a usable number. */
export function whatsAppLink(phone: string, text: string): string | null {
  const number = whatsAppNumber(phone);
  if (number.length < 8) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
