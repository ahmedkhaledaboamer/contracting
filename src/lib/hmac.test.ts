import { describe, expect, it } from 'vitest';
import { hmacSha256Hex, sha256Hex } from './hmac';

describe('sha256 / hmac', () => {
  it('matches the FIPS 180-4 and RFC 4231 vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('a'.repeat(1000))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
    expect(hmacSha256Hex('Jefe', 'what do ya want for nothing?')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
    );
    // A key longer than the block is hashed first; checked against PHP's hash_hmac.
    expect(hmacSha256Hex('k'.repeat(131), 'Test Using Larger Than Block-Size Key - Hash Key First')).toBe(
      '70e4b005732fa7ff79392aa24fb240159b925dbc9f1398420c0f45e6763dcf14'
    );
  });

  it('derives the same token as the API for the same key (IssuedDocuments::verifyToken)', () => {
    expect(
      hmacSha256Hex('base64:mock-app-key-for-invoice-verification', 'invoice-verify|INV-2026-001').slice(0, 24)
    ).toBe('dfc2186fb5d0113c884ec965');
  });
});
