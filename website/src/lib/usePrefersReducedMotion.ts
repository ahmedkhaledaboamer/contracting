'use client';

import { useSyncExternalStore } from 'react';

const query = '(prefers-reduced-motion: reduce)';

const subscribe = (onChange: () => void) => {
  const list = window.matchMedia(query);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
};

/**
 * The visitor's "reduce motion" setting. It reads false for the server render and for hydration, then the real
 * setting right after, so markup that depends on it never differs between server and browser (motion's own
 * useReducedMotion reads the setting during hydration, which breaks it).
 */
export const usePrefersReducedMotion = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
