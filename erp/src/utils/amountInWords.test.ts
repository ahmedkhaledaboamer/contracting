import { describe, expect, it } from 'vitest';
import { amountInWords } from './amountInWords';

describe('amountInWords', () => {
  it('writes dirhams and fils in English', () => {
    expect(amountInWords(50400, 'en')).toBe('UAE dirhams fifty thousand four hundred only');
    expect(amountInWords(1_250_021.05, 'en')).toBe(
      'UAE dirhams one million two hundred and fifty thousand twenty-one and five fils only'
    );
    expect(amountInWords(0.5, 'en')).toBe('UAE dirhams zero and fifty fils only');
  });

  it('and in Arabic', () => {
    expect(amountInWords(50400, 'ar')).toBe('فقط خمسون ألف وأربعمائة درهم إماراتي لا غير');
    expect(amountInWords(2_003.25, 'ar')).toBe('فقط ألفان وثلاثة درهم إماراتي وخمسة وعشرون فلس لا غير');
    expect(amountInWords(5_112, 'ar')).toBe('فقط خمسة آلاف ومائة واثنا عشر درهم إماراتي لا غير');
  });
});
