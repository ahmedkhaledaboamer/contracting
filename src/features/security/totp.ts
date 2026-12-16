/*
 * Time-based one-time passwords (RFC 6238, built on HOTP, RFC 4226) with the browser's Web Crypto HMAC.
 * Defaults match every common authenticator app: SHA-1, 6 digits, 30-second steps. No library is needed.
 */

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';

export const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
/** Codes one step before or after the current one are accepted, for clock drift (RFC 6238 §5.2). */
const TOTP_WINDOW = 1;

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error('security.2fa.badSecret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** HOTP (RFC 4226): HMAC of the 8-byte big-endian counter, dynamically truncated to `digits` digits. */
async function hotp(
  key: Uint8Array,
  counter: number,
  digits = TOTP_DIGITS,
  algorithm: TotpAlgorithm = 'SHA-1'
): Promise<string> {
  const message = new ArrayBuffer(8);
  const view = new DataView(message);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, message));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** The time step a moment falls in. */
const totpCounter = (atMs: number) => Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);

/** The TOTP code for a Base32 secret at a moment. */
export function totp(secret: string, atMs = Date.now(), digits = TOTP_DIGITS, algorithm: TotpAlgorithm = 'SHA-1') {
  return hotp(base32Decode(secret), totpCounter(atMs), digits, algorithm);
}

/**
 * Checks a code against the current step and one step either side. Returns the matching step, or null.
 * Pass `after` (the last step accepted for this user) to refuse a code that was already used (RFC 6238 §5.2).
 */
export async function matchTotp(secret: string, code: string, atMs = Date.now(), after = -1): Promise<number | null> {
  const clean = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const key = base32Decode(secret);
  const now = totpCounter(atMs);
  for (let step = now - TOTP_WINDOW; step <= now + TOTP_WINDOW; step++) {
    if (step <= after) continue;
    if ((await hotp(key, step)) === clean) return step;
  }
  return null;
}

/** A new random secret: 160 bits, as recommended for HMAC-SHA-1, in Base32. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

/** The provisioning URI an authenticator app reads from the QR code. */
export function otpauthUri(secret: string, account: string, issuer = 'Apexaora'): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}
