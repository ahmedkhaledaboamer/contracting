'use client';

import { useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import { ChevronsLeftRight } from 'lucide-react';
import { beforeAfter } from '@/content/photos';
import { dirOf, tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';

const chip = 'rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-md transition-opacity duration-300';

/**
 * A photo before work and after handover, one over the other: the handle reveals the "before" photo from the start
 * side (left in English, right in Arabic). An invisible range input over the photos drives it, so it works by
 * dragging, by a click anywhere and from the keyboard.
 */
export function BeforeAfterSlider({ lang, labels }: { lang: Locale; labels: Dictionary['beforeAfter'] }) {
  const [pairId, setPairId] = useState(beforeAfter[0].id);
  const [pos, setPos] = useState(50);
  const pair = beforeAfter.find((p) => p.id === pairId) ?? beforeAfter[0];
  const rtl = dirOf(lang) === 'rtl';

  return (
    <>
      <div role="group" aria-label={labels.tabsLabel} className="mt-12 flex justify-center">
        <div className="glass inline-flex max-w-full gap-1 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none]">
          {beforeAfter.map((p) => {
            const active = p.id === pair.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPairId(p.id);
                  setPos(50);
                }}
                className={cn(
                  'relative isolate rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:px-5',
                  active ? 'text-white' : 'text-fg-muted hover:text-fg'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="before-after-tab"
                    className="absolute inset-0 -z-10 rounded-full bg-linear-to-r from-[#7e22ce] to-[#2563eb] shadow-[0_8px_24px_-10px_rgb(147_51_234/0.9)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                  />
                )}
                {tr(p.label, lang)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mt-10 aspect-[4/5] overflow-hidden rounded-[2rem] bg-surface-strong shadow-[0_40px_90px_-40px_rgb(76_29_149/0.55)] ring-1 ring-line select-none sm:aspect-[16/10] lg:aspect-[16/9]">
        {/* After: the whole frame. */}
        <Image
          key={`${pair.id}-after`}
          src={pair.after.src}
          alt={tr(pair.after.alt, lang)}
          placeholder="blur"
          fill
          sizes="(min-width: 1280px) 76rem, 100vw"
          className="object-cover"
          style={{ objectPosition: pair.after.position }}
        />
        {/* Before: the same frame, cut at the handle. */}
        <div
          className="absolute inset-0"
          style={{ clipPath: rtl ? `inset(0 0 0 ${100 - pos}%)` : `inset(0 ${100 - pos}% 0 0)` }}
        >
          <Image
            key={`${pair.id}-before`}
            src={pair.before.src}
            alt={tr(pair.before.alt, lang)}
            placeholder="blur"
            fill
            sizes="(min-width: 1280px) 76rem, 100vw"
            className="object-cover"
            style={{ objectPosition: pair.before.position }}
          />
        </div>

        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-black/35 to-transparent" />
        <span aria-hidden className={cn(chip, 'absolute top-4 start-4 sm:top-5 sm:start-5')} style={{ opacity: pos < 12 ? 0 : 1 }}>
          {labels.before}
        </span>
        <span aria-hidden className={cn(chip, 'absolute top-4 end-4 sm:top-5 sm:end-5')} style={{ opacity: pos > 88 ? 0 : 1 }}>
          {labels.after}
        </span>

        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label={labels.slider}
          aria-valuetext={`${labels.before} ${pos}% · ${labels.after} ${100 - pos}%`}
          className="compare-range peer absolute inset-0 z-20 size-full opacity-0"
        />
        {/* The handle: a line and a knob, which shows the keyboard focus of the input. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_18px_rgb(0_0_0/0.45)] rtl:translate-x-1/2"
          style={{ insetInlineStart: `${pos}%` }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 z-10 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#15112b] shadow-[0_10px_30px_-6px_rgb(0_0_0/0.55)] ring-4 ring-white/35 transition-shadow peer-focus-visible:ring-[#9333ea] rtl:translate-x-1/2"
          style={{ insetInlineStart: `${pos}%` }}
        >
          <ChevronsLeftRight className="size-5" />
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          { label: labels.before, caption: pair.before.caption },
          { label: labels.after, caption: pair.after.caption }
        ].map(({ label, caption }) => (
          <div key={label} className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5">
            <dt className="shrink-0 rounded-full bg-linear-to-r from-[#7e22ce] to-[#2563eb] px-3 py-1 text-xs font-semibold text-white">
              {label}
            </dt>
            <dd className="text-sm text-fg-muted">{tr(caption, lang)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
