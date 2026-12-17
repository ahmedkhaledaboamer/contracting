'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { introKey } from '@/lib/intro';

/** Shown at least this long, so the intro reads as deliberate rather than as a flash. */
const MIN_MS = 1700;
/** Leaves after this long even if the page is still loading. */
const MAX_MS = 6000;
const LETTERS = 'APEXAORA'.split('');

/**
 * The intro on the first visit of a session: the mark in a ring that fills as the page loads, a counter to 100%, then
 * a curtain that lifts while the hero comes in. It is drawn by the server and shown by the `is-loading` class that
 * `introScript` puts on <html> before the first paint; this component only drives the counter and the exit.
 */
export function Preloader({ tagline }: { tagline: string }) {
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.classList.contains('is-loading')) return;

    let loaded = document.readyState === 'complete';
    let fontsReady = false;
    let progress = 0;
    let frame = 0;
    let timer = 0;
    const start = performance.now();
    const onLoad = () => (loaded = true);
    window.addEventListener('load', onLoad, { once: true });
    document.fonts?.ready.then(() => (fontsReady = true));

    const finish = () => {
      try {
        sessionStorage.setItem(introKey, '1');
      } catch {
        // Storage blocked: the intro plays again next time.
      }
      html.classList.add('is-leaving');
      html.classList.remove('is-loading');
      timer = window.setTimeout(() => html.classList.remove('is-leaving'), 1600);
    };

    const tick = (now: number) => {
      const elapsed = now - start;
      const ready = (loaded && fontsReady && elapsed > MIN_MS) || elapsed > MAX_MS;
      // Ease towards 90% while loading, then run to 100% once everything is in.
      const target = ready ? 100 : Math.min(90, (elapsed / MIN_MS) * 90);
      progress += (target - progress) * (ready ? 0.14 : 0.06);
      if (ready && progress > 99.6) progress = 100;
      root.current?.style.setProperty('--p', (progress / 100).toFixed(4));
      if (count.current) count.current.textContent = String(Math.round(progress));
      if (progress >= 100) {
        timer = window.setTimeout(finish, 280);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener('load', onLoad);
    };
  }, []);

  return (
    <div ref={root} className="preloader" aria-hidden="true" data-lenis-prevent>
      <div className="preloader-accent" />
      <div className="preloader-panel">
        <div className="preloader-content">
          <div className="relative grid size-44 place-items-center sm:size-52">
            <svg viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-90">
              <defs>
                <linearGradient id="preloader-ring" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#9333ea" />
                  <stop offset="0.6" stopColor="#2563eb" />
                  <stop offset="1" stopColor="#e9bc68" />
                </linearGradient>
              </defs>
              <circle cx="60" cy="60" r="56" fill="none" stroke="var(--line-strong)" strokeWidth="1" />
              <circle
                className="preloader-ring"
                cx="60"
                cy="60"
                r="56"
                fill="none"
                stroke="url(#preloader-ring)"
                strokeWidth="2.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="100"
              />
            </svg>
            {/* A plain <img>, so it shows before the page's scripts have run: a 256 px copy, enough for the 128 px
                mark on sharp screens. Lazy, so returning visitors, for whom the preloader stays hidden, never fetch it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-mark-256.webp"
              alt=""
              width={256}
              height={100}
              loading="lazy"
              className="preloader-mark w-28 sm:w-32"
            />
          </div>
          <p dir="ltr" className="mt-9 mr-[-0.42em] flex font-display text-2xl font-semibold tracking-[0.42em] text-fg sm:text-3xl">
            {LETTERS.map((letter, i) => (
              <span key={i} className="preloader-letter" style={{ '--i': i } as CSSProperties}>
                {letter}
              </span>
            ))}
          </p>
          <p dir="ltr" className="preloader-sub mt-3 mr-[-0.62em] text-[10px] font-semibold tracking-[0.62em] text-gold sm:text-xs">
            CONTRACTING
          </p>
        </div>

        <div className="preloader-footer">
          <p className="preloader-sub max-w-[14rem] text-sm text-fg-muted sm:max-w-none sm:text-base">{tagline}</p>
          <p dir="ltr" className="font-display text-5xl leading-none font-semibold tabular-nums sm:text-7xl">
            <span ref={count}>0</span>
            <span className="text-gradient">%</span>
          </p>
        </div>
        <div className="preloader-track">
          <div className="preloader-bar" />
        </div>
      </div>
    </div>
  );
}
