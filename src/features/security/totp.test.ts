import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, generateTotpSecret, matchTotp, otpauthUri, totp } from './totp';

const ascii = (text: string) => new TextEncoder().encode(text);
const seeds = {
  'SHA-1': base32Encode(ascii('12345678901234567890')),
  'SHA-256': base32Encode(ascii('12345678901234567890123456789012')),
  'SHA-512': base32Encode(ascii('1234567890123456789012345678901234567890123456789012345678901234'))
} as const;

/** RFC 6238 Appendix B: time (seconds) and the expected 8-digit codes for SHA-1, SHA-256 and SHA-512. */
const vectors: [number, string, string, string][] = [
  [59, '94287082', '46119246', '90693936'],
  [1111111109, '07081804', '68084774', '25091201'],
  [1111111111, '14050471', '67062674', '99943326'],
  [1234567890, '89005924', '91819424', '93441116'],
  [2000000000, '69279037', '90698825', '38618901'],
  [20000000000, '65353130', '77737706', '47863826']
];

describe('TOTP (RFC 6238)', () => {
  it.each(vectors)('matches the RFC test vectors at T=%i', async (seconds, sha1, sha256, sha512) => {
    expect(await totp(seeds['SHA-1'], seconds * 1000, 8, 'SHA-1')).toBe(sha1);
    expect(await totp(seeds['SHA-256'], seconds * 1000, 8, 'SHA-256')).toBe(sha256);
    expect(await totp(seeds['SHA-512'], seconds * 1000, 8, 'SHA-512')).toBe(sha512);
  });

  it('round-trips Base32', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Encode(ascii('foobar'))).toBe('MZXW6YTBOI');
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it('accepts the current step and one either side, and nothing further', async () => {
    const secret = seeds['SHA-1'];
    const now = 1_700_000_000_000;
    const at = (steps: number) => totp(secret, now + steps * 30_000);
    expect(await matchTotp(secret, await at(0), now)).not.toBeNull();
    expect(await matchTotp(secret, await at(-1), now)).not.toBeNull();
    expect(await matchTotp(secret, await at(1), now)).not.toBeNull();
    expect(await matchTotp(secret, await at(-2), now)).toBeNull();
    expect(await matchTotp(secret, await at(2), now)).toBeNull();
    expect(await matchTotp(secret, 'abcdef', now)).toBeNull();
  });

  it('refuses a step that was already used', async () => {
    const secret = seeds['SHA-1'];
    const now = 1_700_000_000_000;
    const step = await matchTotp(secret, await totp(secret, now), now);
    expect(step).not.toBeNull();
    expect(await matchTotp(secret, await totp(secret, now), now, step ?? 0)).toBeNull();
  });

  it('builds the otpauth URI an authenticator reads', () => {
    expect(otpauthUri('ABC', 'ceo@demo.local')).toBe(
      'otpauth://totp/Apexaora:ceo%40demo.local?secret=ABC&issuer=Apexaora&algorithm=SHA1&digits=6&period=30'
    );
  });
});
