import Image from 'next/image';
import { BadgeCheck, CircleCheckBig, ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { Parallax } from '@/components/ui/Parallax';
import { photos } from '@/content/photos';
import { projects } from '@/content/projects';
import { numberFormat, tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';

const featured = projects.find((p) => p.id === 'marina-tower') ?? projects[0];

/** Where the hero photo was taken, for the survey tag on it. */
const coordinates = '25.0805° N  55.1403° E';

const corners = [
  'top-0 start-0 border-t-2 border-s-2',
  'top-0 end-0 border-t-2 border-e-2',
  'bottom-0 start-0 border-b-2 border-s-2',
  'bottom-0 end-0 border-b-2 border-e-2'
];

/**
 * Section 1. Dubai Marina fills the screen and fades into the page behind the text; crop marks and a survey tag frame
 * the towers. Along the bottom, a site board with the portal's live data.
 */
export function Hero({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.hero;
  const safeHours = numberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(1_200_000);
  return (
    <section id="top" aria-labelledby="hero-title" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      {/* Phones: the photo across the top, the text below it. Wider screens: the photo behind everything. */}
      <div className="absolute inset-x-0 top-0 -z-10 h-[62svh] lg:inset-0 lg:h-auto">
        <Parallax fill distance={90} className="absolute inset-0">
          <Image
            src={photos.hero.src}
            alt={tr(photos.hero.alt, lang)}
            fill
            placeholder="blur"
            preload
            fetchPriority="high"
            sizes="100vw"
            className="animate-hero-zoom object-cover object-[46%_30%] lg:object-[85%_40%] rtl:lg:object-[40%_40%]"
          />
        </Parallax>
        <div aria-hidden className="hero-wash absolute inset-0" />
      </div>

      {/* Crop marks with a survey tag around the towers. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block">
        <div className="container-x relative h-full">
          <div className="absolute top-40 start-[47rem] end-8 bottom-52 animate-rise [animation-delay:700ms]">
            {corners.map((c) => (
              <span key={c} className={`absolute size-6 border-white/90 ${c}`} />
            ))}
            <p className="absolute top-4 start-4 rounded-md bg-black/45 px-2.5 py-1.5 text-white">
              <span className="block text-[11px] font-semibold tracking-[0.2em] uppercase rtl:text-xs rtl:tracking-normal">
                {t.photoPlace}
              </span>
              <span dir="ltr" className="mt-0.5 block font-mono text-[10px] whitespace-pre text-white/75">
                {coordinates}
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="container-x flex flex-1 flex-col justify-center pt-[52svh] pb-10 lg:pt-32 lg:pb-10">
        <div className="max-w-[40rem]">
          <p className="flex animate-rise items-center gap-3 text-xs font-semibold tracking-[0.2em] text-gold uppercase rtl:text-sm rtl:tracking-normal">
            <span aria-hidden className="h-px w-10 bg-current" />
            {t.eyebrow}
          </p>

          <h1
            id="hero-title"
            className="mt-6 font-display text-[2.6rem] leading-[1.04] font-semibold tracking-[-0.03em] text-balance sm:text-6xl xl:text-[4.25rem] rtl:leading-[1.3] rtl:tracking-normal"
          >
            <span className="block animate-rise [animation-delay:90ms]">
              {t.titleStart} <span className="text-gold">{t.titleHighlight}</span>
              {t.titleSep}
            </span>
            <span className="block animate-rise text-fg-muted [animation-delay:190ms]">{t.titleEnd}</span>
          </h1>

          <p className="mt-6 max-w-xl animate-rise text-base leading-relaxed text-pretty text-fg-muted [animation-delay:300ms] sm:text-lg">
            {t.subtitle}
          </p>

          <div className="mt-8 flex animate-rise flex-wrap gap-3 [animation-delay:400ms]">
            <ButtonLink href="#estimator" arrow size="lg">
              {t.primary}
            </ButtonLink>
            <ButtonLink href="#projects" variant="secondary" size="lg">
              {t.secondary}
            </ButtonLink>
          </div>

          <ul className="mt-7 flex animate-rise flex-wrap gap-x-6 gap-y-3 text-sm text-fg-muted [animation-delay:500ms]">
            {t.trust.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <BadgeCheck aria-hidden className="size-[18px] text-gold" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* The site board: what the client portal shows, live. */}
      <div className="container-x pb-6 sm:pb-8">
        <div className="grid animate-rise grid-cols-2 overflow-hidden rounded-2xl border border-line bg-bg-elevated/95 shadow-[0_24px_60px_-30px_rgb(21_17_43/0.4)] [animation-delay:650ms] sm:grid-cols-3">
          <div className="p-4 sm:px-6 sm:py-5">
            <p className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase rtl:text-xs rtl:tracking-normal">
              {t.cardProgress}
              <span className="flex items-center gap-1.5 text-success">
                <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-success" />
                {dict.portal.live}
              </span>
            </p>
            <p className="mt-1.5 truncate text-sm font-semibold">{t.cardProject}</p>
            <div className="mt-2.5 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-strong">
                <div
                  className="h-full rounded-full bg-linear-to-r from-[#9333ea] to-[#3b82f6] rtl:bg-linear-to-l"
                  style={{ width: `${featured.progress}%` }}
                />
              </div>
              <span className="font-display text-sm font-semibold">{featured.progress}%</span>
            </div>
          </div>

          <div className="flex items-center gap-3.5 border-s border-line p-4 max-sm:hidden sm:px-6 sm:py-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success/12 text-success">
              <CircleCheckBig aria-hidden className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{t.cardCertified}</span>
              <span className="block truncate text-xs text-fg-subtle">{t.cardCertifiedNote}</span>
            </span>
          </div>

          <div className="flex items-center gap-3.5 border-s border-line p-4 sm:px-6 sm:py-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold/12 text-gold">
              <ShieldCheck aria-hidden className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-xl leading-none font-semibold">{safeHours}</span>
              <span className="mt-1 block truncate text-xs text-fg-subtle">{t.cardSafety}</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
