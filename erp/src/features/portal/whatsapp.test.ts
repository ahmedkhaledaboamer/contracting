import { describe, expect, it } from 'vitest';
import { whatsAppLink, whatsAppNumber } from './whatsapp';

describe('manual WhatsApp sharing (FIN-10)', () => {
  it('normalises the number to the international digits wa.me expects', () => {
    expect(whatsAppNumber('+971 50 123 4567')).toBe('971501234567');
    expect(whatsAppNumber('00971-50-123-4567')).toBe('971501234567');
    expect(whatsAppNumber('050 123 4567')).toBe('971501234567');
  });

  it('opens the conversation with the prepared text, or nothing without a usable number', () => {
    expect(whatsAppLink('+971 50 123 4567', 'Sign here: https://x.ae/sign/abc')).toBe(
      'https://wa.me/971501234567?text=Sign%20here%3A%20https%3A%2F%2Fx.ae%2Fsign%2Fabc'
    );
    expect(whatsAppLink('', 'text')).toBeNull();
    expect(whatsAppLink('12', 'text')).toBeNull();
  });
});
