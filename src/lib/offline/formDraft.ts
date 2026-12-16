import { store } from '../../store';

/**
 * UX-01: text typed in a form, kept on this device until it is saved or cancelled, so a lost connection, a reload or
 * a closed tab does not lose it. Only forms that ask for it (FormDialog's `draft`), only their text: never a file, an
 * amount or anything financial. A draft belongs to the signed-in person and goes when they sign out.
 */
type Draft = Record<string, string | string[]>;

const PREFIX = 'hh.draft.';
const MAX_AGE = 14 * 86_400_000;
const keyOf = (name: string) => `${PREFIX}${store.getState().auth.user?.id ?? ''}.${name}`;

export function readDraft(name: string): Draft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(name)) ?? 'null') as { at: number; values: Draft } | null;
    return saved && Date.now() - saved.at < MAX_AGE ? saved.values : null;
  } catch {
    return null;
  }
}

export function saveDraft(name: string, values: Draft) {
  try {
    localStorage.setItem(keyOf(name), JSON.stringify({ at: Date.now(), values }));
  } catch {
    // Full or blocked storage: the form still works, without a kept draft.
  }
}

export function clearDraft(name: string) {
  try {
    localStorage.removeItem(keyOf(name));
  } catch {
    // Nothing was kept.
  }
}

/** Signing out leaves nothing typed behind for the next person on this device. */
export function clearAllDrafts() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}
