import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { LOADING_FINISH_MS, LOADING_SHOW_DELAY_MS, LOADING_TRICKLE_MS, useLoadingProgress } from './useLoadingProgress';

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('useLoadingProgress', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stays hidden for loads that end before the delay', () => {
    const { result, rerender } = renderHook(({ busy }) => useLoadingProgress(busy), { initialProps: { busy: true } });
    advance(LOADING_SHOW_DELAY_MS - 50);
    expect(result.current.visible).toBe(false);
    rerender({ busy: false });
    advance(LOADING_SHOW_DELAY_MS + LOADING_FINISH_MS);
    expect(result.current.visible).toBe(false);
  });

  it('appears after the delay and trickles up without reaching the end', () => {
    const { result } = renderHook(() => useLoadingProgress(true));
    advance(LOADING_SHOW_DELAY_MS);
    expect(result.current.visible).toBe(true);
    const first = result.current.value;
    advance(LOADING_TRICKLE_MS * 3);
    expect(result.current.value).toBeGreaterThan(first);
    advance(LOADING_TRICKLE_MS * 200);
    expect(result.current.value).toBeLessThan(1);
    expect(result.current.finishing).toBe(false);
  });

  it('completes to 100% when loading ends, then hides', () => {
    const { result, rerender } = renderHook(({ busy }) => useLoadingProgress(busy), { initialProps: { busy: true } });
    advance(LOADING_SHOW_DELAY_MS);
    rerender({ busy: false });
    expect(result.current).toEqual({ visible: true, value: 1, finishing: true });
    advance(LOADING_FINISH_MS);
    expect(result.current.visible).toBe(false);
  });

  it('keeps still when trickling is off (reduced motion)', () => {
    const { result } = renderHook(() => useLoadingProgress(true, { trickle: false }));
    advance(LOADING_SHOW_DELAY_MS);
    const first = result.current.value;
    advance(LOADING_TRICKLE_MS * 5);
    expect(result.current.value).toBe(first);
  });
});
