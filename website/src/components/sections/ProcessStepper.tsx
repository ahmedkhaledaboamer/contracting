'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import {
  ClipboardList,
  FileSignature,
  HardHat,
  KeyRound,
  MessagesSquare,
  Pause,
  Play,
  ScanLine,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react';
import { steps, type StepIcon } from '@/content/process';
import { numberFormat, tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';

const icons: Record<StepIcon, LucideIcon> = {
  enquiry: MessagesSquare,
  survey: ScanLine,
  boq: ClipboardList,
  contract: FileSignature,
  build: HardHat,
  handover: KeyRound,
  care: ShieldCheck
};

/** How long each step stays on screen while the stepper plays. */
const STEP_MS = 5000;

export function ProcessStepper({ lang, labels }: { lang: Locale; labels: Dictionary['process'] }) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { amount: 0.35 });
  const reduce = usePrefersReducedMotion();
  const running = playing && !held && inView && !reduce;
  const two = numberFormat(lang, { minimumIntegerDigits: 2 });

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setActive((i) => (i + 1) % steps.length), STEP_MS);
    return () => clearTimeout(timer);
  }, [running, active]);

  /** Arrow keys move between the tabs (mirrored in Arabic), Home and End jump to the ends. */
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    let to: number | null = null;
    if (next) to = (active + next + steps.length) % steps.length;
    if (e.key === 'Home') to = 0;
    if (e.key === 'End') to = steps.length - 1;
    if (to === null) return;
    e.preventDefault();
    setActive(to);
    document.getElementById(`step-tab-${to}`)?.focus();
  };

  const step = steps[active];
  const Icon = icons[step.icon];

  return (
    <div ref={box} className="mt-16">
      {/* Large screens: a timeline of tabs and the chosen step below it. */}
      <div
        className="hidden lg:block"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <div className="relative">
          <div aria-hidden className="absolute inset-x-[calc(100%/14)] top-7 h-px bg-line-strong" />
          <motion.div
            aria-hidden
            className="absolute start-[calc(100%/14)] top-7 h-px w-[calc(100%*6/7)] origin-left bg-linear-to-r from-[#9333ea] via-[#6d28d9] to-[#3b82f6] rtl:origin-right rtl:bg-linear-to-l"
            initial={false}
            animate={{ scaleX: active / (steps.length - 1) }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
          <div role="tablist" aria-label={labels.title} className="relative grid grid-cols-7">
            {steps.map((s, i) => {
              const StepIcon = icons[s.icon];
              const current = i === active;
              return (
                <button
                  key={s.icon}
                  id={`step-tab-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={current}
                  aria-controls="step-panel"
                  tabIndex={current ? 0 : -1}
                  onClick={() => setActive(i)}
                  onKeyDown={onKey}
                  className="group flex flex-col items-center px-2 text-center focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      'relative grid size-14 place-items-center rounded-2xl border transition-all duration-500 group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-brand-ink',
                      current
                        ? 'scale-110 border-transparent bg-linear-to-br from-[#9333ea] to-[#2563eb] text-white shadow-[0_12px_30px_-8px_rgb(147_51_234/0.8)]'
                        : i < active
                          ? 'border-brand/40 bg-bg-elevated text-brand-ink'
                          : 'border-line bg-bg-elevated text-fg-subtle group-hover:text-fg'
                    )}
                  >
                    <StepIcon aria-hidden className="size-6" />
                  </span>
                  <span className="mt-4 text-xs font-semibold text-fg-subtle">
                    {labels.step} {two.format(i + 1)}
                  </span>
                  <span
                    className={cn(
                      'mt-1 text-sm leading-snug font-medium transition-colors',
                      current ? 'text-fg' : 'text-fg-muted group-hover:text-fg'
                    )}
                  >
                    {tr(s.title, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          id="step-panel"
          role="tabpanel"
          aria-labelledby={`step-tab-${active}`}
          className="ring-gradient glass relative mt-12 overflow-hidden rounded-3xl"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35 }}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-10 p-10"
            >
              <span className="font-display text-7xl leading-none font-semibold text-gradient">{two.format(active + 1)}</span>
              <div>
                <h3 className="flex items-center gap-3 font-display text-2xl font-semibold">
                  <Icon aria-hidden className="size-6 text-gold" />
                  {tr(step.title, lang)}
                </h3>
                <p className="mt-3 max-w-2xl leading-relaxed text-fg-muted">{tr(step.text, lang)}</p>
              </div>
              <div className="rounded-2xl border border-gold/30 bg-gold/10 px-5 py-4">
                <p className="text-xs font-semibold text-gold">{labels.deliverable}</p>
                <p className="mt-1 font-semibold">{tr(step.deliverable, lang)}</p>
              </div>
            </motion.div>
          </AnimatePresence>
          {/* How long until the next step. */}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
            <span
              key={`${active}-${running}`}
              className="block h-full origin-left bg-linear-to-r from-[#9333ea] to-[#3b82f6] rtl:origin-right"
              style={{
                animation: running ? `grow ${STEP_MS}ms linear forwards` : undefined,
                transform: running ? undefined : 'scaleX(0)'
              }}
            />
          </div>
        </div>

        {!reduce && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? labels.pause : labels.play}
              title={playing ? labels.pause : labels.play}
              className="grid size-10 place-items-center rounded-full border border-line text-fg-muted transition hover:border-line-strong hover:text-fg"
            >
              {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
            </button>
          </div>
        )}
      </div>

      {/* Small screens: every step, one below the other. */}
      <div className="relative lg:hidden">
        <span aria-hidden className="absolute start-7 top-4 bottom-4 w-px bg-linear-to-b from-[#9333ea] via-line-strong to-transparent" />
        <ol className="relative space-y-4">
        {steps.map((s, i) => {
          const StepIcon = icons[s.icon];
          return (
            <li key={s.icon} className="relative flex gap-5">
              <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-[#9333ea] to-[#2563eb] text-white shadow-[0_10px_24px_-10px_rgb(147_51_234/0.8)]">
                <StepIcon aria-hidden className="size-6" />
              </span>
              <div className="glass flex-1 rounded-2xl p-5">
                <p className="text-xs font-semibold text-fg-subtle">
                  {labels.step} {two.format(i + 1)}
                </p>
                <h3 className="mt-1 font-display text-lg font-semibold">{tr(s.title, lang)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">{tr(s.text, lang)}</p>
                <p className="mt-3 inline-flex flex-wrap gap-x-1.5 rounded-xl bg-gold/10 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-gold">{labels.deliverable}:</span>
                  <span className="font-medium">{tr(s.deliverable, lang)}</span>
                </p>
              </div>
            </li>
          );
        })}
        </ol>
      </div>
    </div>
  );
}
