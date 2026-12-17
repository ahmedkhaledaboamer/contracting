'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import { ClipboardCheck, FileCheck2, Flag, HardHat, Layers, ShieldCheck, Truck, type LucideIcon } from 'lucide-react';
import { portalDemo, portalFeed, type FeedIcon } from '@/content/portal';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';

const feedIcons: Record<FeedIcon, LucideIcon> = {
  pour: Layers,
  inspection: ClipboardCheck,
  safety: HardHat,
  certificate: FileCheck2,
  delivery: Truck
};

/* The progress S-curve. A polynomial (smootherstep) keeps the path identical on the server and in the browser. */
const W = 320;
const H = 112;
const s = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** "Today": where the planned curve reaches the planned progress. */
const TODAY = 0.616;
const BEHIND = portalDemo.progress / 100 / s(TODAY);
const point = (t: number, k = 1) => `${(t * W).toFixed(1)} ${(H - 6 - s(t) * k * (H - 14)).toFixed(1)}`;
const curve = (to: number, k = 1) =>
  Array.from({ length: Math.round(to * 40) + 1 }, (_, i) => `${i ? 'L' : 'M'}${point(Math.min(to, i / 40), k)}`).join(' ');
const plannedPath = curve(1);
const actualPath = curve(TODAY, BEHIND);
const actualArea = `${actualPath} L${(TODAY * W).toFixed(1)} ${H} L0 ${H} Z`;
const todayY = H - 6 - s(TODAY) * BEHIND * (H - 14);

const FEED_MS = 3200;

/** A live-looking preview of the client portal (sample data). */
export function PortalMock({ lang, labels }: { lang: Locale; labels: Dictionary['portal'] }) {
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { amount: 0.4 });
  const seen = useInView(box, { once: true, amount: 0.3 });
  const reduce = usePrefersReducedMotion();
  const [tick, setTick] = useState(0);
  const n = portalFeed.length;

  useEffect(() => {
    if (!inView || reduce) return;
    const timer = setInterval(() => setTick((t) => t + 1), FEED_MS);
    return () => clearInterval(timer);
  }, [inView, reduce]);

  // The newest entry arrives on top and the oldest leaves at the bottom.
  const visible = [0, 1, 2].map((k) => (((k - tick) % n) + n) % n);

  return (
    <div
      ref={box}
      role="img"
      aria-label={`${labels.windowTitle}: ${tr(portalDemo.project, lang)}, ${labels.overall} ${portalDemo.progress}%`}
      className="ring-gradient relative overflow-hidden rounded-3xl bg-bg-elevated text-start shadow-[0_50px_120px_-40px_rgb(76_29_149/0.75)]"
    >
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span aria-hidden className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="text-xs font-medium text-fg-subtle">{labels.windowTitle}</span>
        <span className="ms-auto inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-xs font-semibold text-success">
          <span className="size-1.5 animate-pulse-dot rounded-full bg-success" />
          {labels.live}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{tr(portalDemo.project, lang)}</p>
          <p className="mt-0.5 text-xs text-fg-subtle">{tr(portalDemo.place, lang)}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-line px-2.5 py-1 text-fg-muted">
              {labels.planned} <b className="font-semibold text-fg">{portalDemo.planned}%</b>
            </span>
            <span className="rounded-full border border-brand/40 bg-brand/10 px-2.5 py-1 text-fg-muted">
              {labels.actual} <b className="font-semibold text-fg">{portalDemo.progress}%</b>
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1.5">
        <div className="relative size-24">
          <svg viewBox="0 0 80 80" className="size-full -rotate-90">
            <defs>
              <linearGradient id="portal-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#a855f7" />
                <stop offset="1" stopColor="#3b82f6" />
              </linearGradient>
            </defs>
            <circle cx="40" cy="40" r="33" fill="none" stroke="var(--line-strong)" strokeWidth="7" />
            <motion.circle
              cx="40"
              cy="40"
              r="33"
              fill="none"
              stroke="url(#portal-ring)"
              strokeWidth="7"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: seen ? portalDemo.progress / 100 : 0 }}
              transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-display text-xl font-semibold">
            {portalDemo.progress}%
          </span>
        </div>
        <span className="text-[11px] text-fg-subtle">{labels.overall}</span>
        </div>
      </div>

      <div className="mx-5 rounded-2xl border border-line bg-surface p-4 sm:mx-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">{labels.curve}</span>
          <span className="flex items-center gap-3 text-fg-subtle">
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-fg-subtle" />
              {labels.planned}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-linear-to-r from-[#a855f7] to-[#3b82f6]" />
              {labels.actual}
            </span>
          </span>
        </div>
        {/* SVG coordinates do not mirror, so the chart reads left to right in both languages. */}
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full overflow-visible">
          <defs>
            <linearGradient id="portal-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#a855f7" />
              <stop offset="1" stopColor="#3b82f6" />
            </linearGradient>
            <linearGradient id="portal-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#7c3aed" stopOpacity="0.35" />
              <stop offset="1" stopColor="#7c3aed" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--line)" strokeDasharray="2 4" />
          ))}
          <motion.path
            d={plannedPath}
            fill="none"
            stroke="var(--fg-subtle)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            initial={{ opacity: 0 }}
            animate={{ opacity: seen ? 0.8 : 0 }}
            transition={{ duration: 0.8 }}
          />
          <motion.path
            d={actualArea}
            fill="url(#portal-area)"
            initial={{ opacity: 0 }}
            animate={{ opacity: seen ? 1 : 0 }}
            transition={{ duration: 0.8, delay: 1 }}
          />
          <motion.path
            d={actualPath}
            fill="none"
            stroke="url(#portal-line)"
            strokeWidth="3"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: seen ? 1 : 0 }}
            transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          />
          <line
            x1={TODAY * W}
            x2={TODAY * W}
            y1="0"
            y2={H}
            stroke="var(--gold)"
            strokeOpacity="0.6"
            strokeDasharray="3 3"
          />
          <circle cx={TODAY * W} cy={todayY} r="9" fill="#9333ea" opacity="0.25" className="animate-ping [transform-box:fill-box] [transform-origin:center]" />
          <circle cx={TODAY * W} cy={todayY} r="4.5" fill="#fff" stroke="#9333ea" strokeWidth="2.5" />
        </svg>
      </div>

      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-[1.45fr_1fr] sm:p-6">
        <div>
          <p className="text-xs font-semibold">{labels.activity}</p>
          <ul className="mt-3 space-y-2">
            <AnimatePresence initial={false} mode="popLayout">
              {visible.map((index, k) => {
                const item = portalFeed[index];
                const Icon = feedIcons[item.icon];
                return (
                  <motion.li
                    key={index}
                    layout
                    initial={{ opacity: 0, y: -14, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border px-3 py-2.5',
                      k === 0 ? 'border-brand/40 bg-brand/10' : 'border-line bg-surface'
                    )}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-strong text-brand-ink">
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium">{tr(item.text, lang)}</span>
                      <span className="block text-[11px] text-fg-subtle">{tr(item.when, lang)}</span>
                    </span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </div>
        <div className="grid grid-cols-1 content-start gap-3">
          <div className="rounded-2xl border border-success/30 bg-success/10 p-4">
            <ShieldCheck aria-hidden className="size-5 text-success" />
            <p className="mt-2 font-display text-2xl leading-none font-semibold">{portalDemo.safeDays}</p>
            <p className="mt-1.5 text-[11px] leading-snug text-fg-muted">{labels.safeDays}</p>
          </div>
          <div className="rounded-2xl border border-gold/30 bg-gold/10 p-4">
            <Flag aria-hidden className="size-5 text-gold" />
            <p className="mt-2 text-[11px] text-fg-subtle">{labels.nextMilestone}</p>
            <p className="text-sm font-semibold">{tr(portalDemo.milestone, lang)}</p>
            <p className="text-[11px] text-fg-muted">{tr(portalDemo.milestoneWhen, lang)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
