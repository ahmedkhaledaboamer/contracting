import { describe, expect, it } from 'vitest';
import { en } from '../../lib/locales/en';
import { ar } from '../../lib/locales/ar';
import { predictionKinds } from './permissions';

describe('predictive alert inputs are documented (AI-01)', () => {
  it('states the data, time window and rules of every alert type in both languages', () => {
    for (const locale of [en, ar]) {
      const inputs = locale.ai.risks.inputs as unknown as Record<string, Record<string, string>>;
      for (const kind of predictionKinds)
        for (const part of ['data', 'window', 'rules'])
          expect(inputs[kind]?.[part]?.length ?? 0, `${kind}.${part}`).toBeGreaterThan(20);
    }
  });
});
