import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => cleanup());

// The app downloads a language when needed; tests use both, so both are loaded before any test runs.
const { loadLanguage } = await import('../lib/i18n');
await Promise.all([loadLanguage('en'), loadLanguage('ar')]);

// The features Settings › Features keeps off by default (SMS, card gateway, maps…) are on in tests, so each module's
// tests exercise what it built; settingsFeatures.test.ts turns them off and checks the fallbacks.
const { featureToggles } = await import('../data/settings');
for (const id of Object.keys(featureToggles) as (keyof typeof featureToggles)[]) featureToggles[id] = true;
