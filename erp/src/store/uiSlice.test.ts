import { describe, expect, it } from 'vitest';
import { applyDefaultLanguage, toggleLanguage, uiReducer, type UiState } from './uiSlice';

const base = uiReducer(undefined, { type: 'init' });

describe('company default language', () => {
  it('applies to someone who has not picked a language', () => {
    const state: UiState = { ...base, language: 'en', languageChosen: false };
    expect(uiReducer(state, applyDefaultLanguage('ar')).language).toBe('ar');
  });

  it('never overrides a language the person picked', () => {
    const picked = uiReducer({ ...base, language: 'ar', languageChosen: false }, toggleLanguage());
    expect(picked).toMatchObject({ language: 'en', languageChosen: true });
    expect(uiReducer(picked, applyDefaultLanguage('ar')).language).toBe('en');
  });
});
