'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { motion, useSpring, useTransform } from 'motion/react';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  CircleCheckBig,
  Construction,
  House,
  PaintRoller,
  type LucideIcon
} from 'lucide-react';
import { ForwardArrow, buttonClass } from '@/components/ui/Button';
import { emirateIds, emirates, type Emirate } from '@/content/options';
import { numberFormat, tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import {
  ESTIMATE_EVENT,
  budgetBand,
  estimate,
  estimateTypeIds,
  estimateTypes,
  finishIds,
  finishes,
  paymentPlan,
  type EstimateDetail,
  type EstimateType,
  type Finish
} from '@/lib/estimate';

const typeIcons: Record<EstimateType, LucideIcon> = {
  villa: House,
  building: Building2,
  fitout: PaintRoller,
  infrastructure: Construction
};

const planColours = ['from-[#e9bc68] to-[#f6dfa8]', 'from-[#9333ea] to-[#2563eb]', 'from-[#8f88ad] to-[#c3bdda]'];
const splitColours = ['#9333ea', '#6d28d9', '#2563eb', '#e9bc68', '#8f88ad'];

const glide = { stiffness: 120, damping: 24, mass: 0.6 };

/** A number that glides to its new value. */
function Glide({ value, format }: { value: number; format: Intl.NumberFormat }) {
  const spring = useSpring(value, glide);
  const text = useTransform(spring, (v) => format.format(v));
  useEffect(() => {
    spring.set(value);
  }, [spring, value]);
  // Number formats can differ slightly between the server's and the browser's Intl data.
  return <motion.span suppressHydrationWarning>{text}</motion.span>;
}

/** A low–high range that glides to its new values. Intl writes a shared unit once: "1.05–1.29 مليون". */
function GlideRange({ low, high, format }: { low: number; high: number; format: Intl.NumberFormat }) {
  const from = useSpring(low, glide);
  const to = useSpring(high, glide);
  const text = useTransform([from, to], ([a, b]: number[]) => format.formatRange(Math.min(a, b), Math.max(a, b)));
  useEffect(() => {
    from.set(low);
    to.set(high);
  }, [from, to, low, high]);
  return <motion.span suppressHydrationWarning>{text}</motion.span>;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

/** The instant estimator: project type, area, finish and emirate in; budget, programme and payment plan out. */
export function EstimatorTool({ lang, labels }: { lang: Locale; labels: Dictionary['estimator'] }) {
  const [type, setType] = useState<EstimateType>('villa');
  const [area, setArea] = useState(estimateTypes.villa.area.initial);
  const [finish, setFinish] = useState<Finish>('premium');
  const [emirate, setEmirate] = useState<Emirate>('dubai');
  const [sent, setSent] = useState(false);
  const reduce = usePrefersReducedMotion();

  const model = estimateTypes[type];
  const result = estimate({ type, area, finish, emirate });
  const compact = useMemo(() => numberFormat(lang, { notation: 'compact', maximumFractionDigits: 2 }), [lang]);
  const plain = useMemo(() => numberFormat(lang), [lang]);
  const money = useMemo(
    () => numberFormat(lang, { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }),
    [lang]
  );
  const monthsWord = lang === 'ar' && result.months >= 3 && result.months <= 10 ? labels.monthsFew : labels.months;
  const position = (area - model.area.min) / (model.area.max - model.area.min);
  const topShare = Math.max(...model.split.map((s) => s.share));
  const currencyFirst = lang === 'en';

  const changed = () => setSent(false);

  const send = () => {
    const range = compact.formatRange(result.low, result.high);
    const detail: EstimateDetail = {
      type,
      emirate,
      band: budgetBand((result.low + result.high) / 2),
      message: fill(labels.summary, {
        type: tr(model.label, lang),
        area: `${plain.format(area)} ${labels.unit}`,
        finish: tr(finishes[finish], lang),
        emirate: tr(emirates[emirate], lang),
        range: currencyFirst ? `${labels.currency} ${range}` : `${range} ${labels.currency}`,
        months: `${result.months} ${monthsWord}`
      })
    };
    window.dispatchEvent(new CustomEvent(ESTIMATE_EVENT, { detail }));
    setSent(true);
    document.getElementById('contact')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    document.getElementById('enquiry-name')?.focus({ preventScroll: true });
  };

  return (
    <div className="mt-16 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.12fr]">
      {/* Inputs */}
      <div className="glass space-y-9 rounded-3xl p-6 sm:p-8 lg:sticky lg:top-28 lg:self-start">
        <fieldset>
          <legend className="text-sm font-semibold">{labels.type}</legend>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {estimateTypeIds.map((id) => {
              const Icon = typeIcons[id];
              return (
                <label
                  key={id}
                  className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-2 py-4 text-center text-sm font-medium text-fg-muted transition hover:border-line-strong hover:text-fg has-checked:border-transparent has-checked:bg-linear-to-br has-checked:from-[#7e22ce] has-checked:to-[#2563eb] has-checked:text-white has-checked:shadow-[0_12px_30px_-12px_rgb(147_51_234/0.9)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-ink"
                >
                  <input
                    type="radio"
                    name="estimate-type"
                    value={id}
                    checked={type === id}
                    onChange={() => {
                      setType(id);
                      setArea(estimateTypes[id].area.initial);
                      changed();
                    }}
                    className="sr-only"
                  />
                  <Icon aria-hidden className="size-6" />
                  {tr(estimateTypes[id].label, lang)}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <div className="flex items-baseline justify-between gap-4">
            <label htmlFor="estimate-area" className="text-sm font-semibold">
              {tr(model.areaLabel, lang)}
            </label>
            <output htmlFor="estimate-area" className="font-display text-2xl font-semibold" suppressHydrationWarning>
              {plain.format(area)} <span className="text-sm font-medium text-fg-muted">{labels.unit}</span>
            </output>
          </div>
          <input
            id="estimate-area"
            type="range"
            min={model.area.min}
            max={model.area.max}
            step={model.area.step}
            value={area}
            onChange={(e) => {
              setArea(Number(e.target.value));
              changed();
            }}
            aria-valuetext={`${plain.format(area)} ${labels.unit}`}
            style={{ '--p': position } as CSSProperties}
            className="range mt-5"
          />
          <div className="mt-2 flex justify-between text-xs text-fg-subtle" suppressHydrationWarning>
            <span>{plain.format(model.area.min)}</span>
            <span>{plain.format(model.area.max)}</span>
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">{labels.finish}</legend>
          <div className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1">
            {finishIds.map((id) => (
              <label
                key={id}
                className="cursor-pointer rounded-xl py-2.5 text-center text-sm font-medium text-fg-muted transition hover:text-fg has-checked:bg-fg has-checked:text-bg has-focus-visible:outline-2 has-focus-visible:outline-brand-ink"
              >
                <input
                  type="radio"
                  name="estimate-finish"
                  value={id}
                  checked={finish === id}
                  onChange={() => {
                    setFinish(id);
                    changed();
                  }}
                  className="sr-only"
                />
                {tr(finishes[id], lang)}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="estimate-emirate" className="text-sm font-semibold">
            {labels.emirate}
          </label>
          <div className="relative mt-4">
            <select
              id="estimate-emirate"
              value={emirate}
              onChange={(e) => {
                setEmirate(e.target.value as Emirate);
                changed();
              }}
              className="w-full cursor-pointer appearance-none rounded-2xl border border-line bg-surface px-4 py-3.5 pe-11 text-sm font-medium text-fg transition hover:border-line-strong"
            >
              {emirateIds.map((id) => (
                <option key={id} value={id} className="bg-bg-elevated">
                  {tr(emirates[id], lang)}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute end-4 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          </div>
        </div>
      </div>

      {/* Result */}
      <div className="ring-gradient relative overflow-hidden rounded-3xl bg-bg-elevated p-6 shadow-[0_40px_100px_-50px_rgb(147_51_234/0.8)] sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -end-32 size-80 rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)]"
        />
        <div className="relative">
          <p className="text-sm font-semibold text-fg-muted">{labels.result}</p>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl rtl:text-[2rem] rtl:tracking-normal sm:rtl:text-[2.6rem]">
            {currencyFirst && <span className="text-xl text-fg-subtle">{labels.currency}</span>}
            <span className="text-gradient">
              <GlideRange low={result.low} high={result.high} format={compact} />
            </span>
            {!currencyFirst && <span className="text-xl text-fg-subtle">{labels.currency}</span>}
          </p>
          <p className="mt-2 text-sm text-fg-muted">
            ≈ <Glide value={result.rate} format={money} /> {labels.perSqm}
          </p>

          <div className="mt-7 flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
              <CalendarClock aria-hidden className="size-5" />
            </span>
            <div>
              <p className="text-xs text-fg-subtle">{labels.duration}</p>
              <p className="font-display text-xl font-semibold">
                ≈ {result.months} {monthsWord}
              </p>
            </div>
          </div>

          <h3 className="mt-8 text-sm font-semibold">{labels.payment}</h3>
          <div aria-hidden className="mt-3 flex h-3 gap-1 overflow-hidden rounded-full">
            {paymentPlan.map((part, i) => (
              <span
                key={part.label.en}
                className={cn('h-full rounded-full bg-linear-to-r rtl:bg-linear-to-l', planColours[i])}
                style={{ width: `${part.share}%` }}
              />
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {paymentPlan.map((part, i) => (
              <li key={part.label.en} className="text-sm">
                <p className="flex items-center gap-2 font-semibold">
                  <span aria-hidden className={cn('size-2.5 rounded-full bg-linear-to-r', planColours[i])} />
                  {part.share}% · {tr(part.label, lang)}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-fg-subtle">{tr(part.note, lang)}</p>
              </li>
            ))}
          </ul>

          <h3 className="mt-8 text-sm font-semibold">{labels.split}</h3>
          <ul className="mt-4 space-y-3">
            {model.split.map((part, i) => (
              <li key={part.label.en}>
                <p className="flex justify-between gap-3 text-sm">
                  <span className="text-fg-muted">{tr(part.label, lang)}</span>
                  <span className="font-semibold" suppressHydrationWarning>
                    {part.share}% · {compact.format((result.total * part.share) / 100)}
                  </span>
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: splitColours[i] }}
                    initial={false}
                    animate={{ width: `${(part.share / topShare) * 100}%` }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-8 text-xs leading-relaxed text-fg-subtle">{labels.disclaimer}</p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button type="button" onClick={send} className={buttonClass('primary', undefined, 'lg')}>
              {labels.cta}
              <ForwardArrow />
            </button>
            <p role="status" className="flex items-center gap-2 text-sm text-success">
              {sent && (
                <>
                  <CircleCheckBig aria-hidden className="size-4" />
                  {labels.sent}
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
