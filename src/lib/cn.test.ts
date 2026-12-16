import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('joins classes and lets later Tailwind utilities win', () => {
    expect(cn('p-2', false, 'p-4')).toBe('p-4');
  });
});
