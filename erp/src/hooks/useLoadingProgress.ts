import { useEffect, useState } from 'react';

/** Wait this long before showing the bar, so loads that finish quickly never flash it. */
export const LOADING_SHOW_DELAY_MS = 150;
/** How often the bar creeps forward while loading. */
export const LOADING_TRICKLE_MS = 300;
/** Time to fill to 100% and fade out once loading ends (matches the .top-loading-bar transitions). */
export const LOADING_FINISH_MS = 500;
const START = 0.1;
const CEILING = 0.94;

/** Each step covers part of the remaining distance, so the bar slows down and never reaches the end by itself. */
const trickle = (value: number) => Math.min(CEILING, value + (CEILING - value) * 0.1);

export interface LoadingProgress {
  /** Whether the bar is on screen. */
  visible: boolean;
  /** Fill from 0 to 1. */
  value: number;
  /** Loading has ended: the bar is filling to 100% and fading out. */
  finishing: boolean;
}

/**
 * Progress for a top-of-page loading bar driven by a busy flag: it appears only after a short delay, trickles up while
 * busy, then completes to 100% and disappears. With `trickle: false` (reduced motion) the value stays still.
 */
export function useLoadingProgress(busy: boolean, { trickle: animate = true } = {}): LoadingProgress {
  const [state, setState] = useState({ shown: false, value: 0 });
  const { shown } = state;

  // Show after the delay, if still busy by then.
  useEffect(() => {
    if (!busy || shown) return undefined;
    const timer = window.setTimeout(() => setState({ shown: true, value: START }), LOADING_SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [busy, shown]);

  // Creep forward while busy.
  useEffect(() => {
    if (!busy || !shown || !animate) return undefined;
    const timer = window.setInterval(
      () => setState((s) => (s.shown ? { ...s, value: trickle(s.value) } : s)),
      LOADING_TRICKLE_MS
    );
    return () => window.clearInterval(timer);
  }, [busy, shown, animate]);

  // Finished: the bar renders full while it fades, then hides. Busy again before then keeps it on screen.
  useEffect(() => {
    if (busy || !shown) return undefined;
    const timer = window.setTimeout(() => setState({ shown: false, value: 0 }), LOADING_FINISH_MS);
    return () => window.clearTimeout(timer);
  }, [busy, shown]);

  const finishing = shown && !busy;
  return { visible: shown, value: finishing ? 1 : state.value, finishing };
}
