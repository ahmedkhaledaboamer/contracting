'use client';

import { useRef } from 'react';
import { ArrowLeft, ArrowRight, Quote } from 'lucide-react';
import { testimonials } from '@/content/testimonials';
import { tr, type Locale } from '@/i18n/config';

/** Client quotes in a row that scrolls and snaps; the arrows follow the reading direction. */
export function TestimonialCarousel({
  lang,
  labels
}: {
  lang: Locale;
  labels: { title: string; prev: string; next: string };
}) {
  const track = useRef<HTMLUListElement>(null);

  const move = (forward: boolean) => {
    const el = track.current;
    if (!el) return;
    const card = el.querySelector('li');
    const step = card ? card.getBoundingClientRect().width + 20 : el.clientWidth * 0.8;
    // In a right-to-left row, "forward" scrolls towards the left.
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: (forward ? step : -step) * (rtl ? -1 : 1), behavior: 'smooth' });
  };

  return (
    <div className="mt-14">
      <ul
        ref={track}
        tabIndex={0}
        aria-label={labels.title}
        className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-5 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 xl:mx-0 xl:scroll-px-0 xl:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {testimonials.map((item) => (
          <li key={item.initials} className="w-[86%] shrink-0 snap-start sm:w-[58%] lg:w-[calc((100%-2.5rem)/3)]">
            <figure className="glass relative flex h-full flex-col overflow-hidden rounded-3xl p-7 sm:p-8">
              <Quote aria-hidden className="absolute -top-2 end-4 size-24 rotate-180 text-brand/10" />
              <Quote aria-hidden className="relative size-7 text-gold" />
              <blockquote className="relative mt-5 text-[17px] leading-relaxed text-pretty">
                <p>{tr(item.quote, lang)}</p>
              </blockquote>
              <figcaption className="relative mt-auto flex items-center gap-3.5 pt-8">
                <span
                  aria-hidden
                  className="grid size-12 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#9333ea] to-[#2563eb] font-display text-sm font-semibold text-white ring-4 ring-brand/15"
                >
                  {item.initials}
                </span>
                <span>
                  <span className="block font-semibold">{tr(item.role, lang)}</span>
                  <span className="block text-sm text-fg-subtle">{tr(item.org, lang)}</span>
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center gap-2 lg:justify-end">
        <button
          type="button"
          onClick={() => move(false)}
          aria-label={labels.prev}
          className="grid size-11 place-items-center rounded-full border border-line text-fg-muted transition hover:border-line-strong hover:bg-surface-strong hover:text-fg"
        >
          <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
        </button>
        <button
          type="button"
          onClick={() => move(true)}
          aria-label={labels.next}
          className="grid size-11 place-items-center rounded-full border border-line text-fg-muted transition hover:border-line-strong hover:bg-surface-strong hover:text-fg"
        >
          <ArrowRight aria-hidden className="size-5 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}
