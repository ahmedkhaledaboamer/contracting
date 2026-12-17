import Image from 'next/image';
import {
  Building2,
  Cable,
  Construction,
  PaintRoller,
  PencilRuler,
  Sparkles,
  Wrench,
  type LucideIcon
} from 'lucide-react';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { Spotlight } from '@/components/ui/Spotlight';
import { services, type ServiceIcon } from '@/content/services';
import { numberFormat, tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';

const icons: Record<ServiceIcon, LucideIcon> = {
  building: Building2,
  fitout: PaintRoller,
  infrastructure: Construction,
  mep: Cable,
  design: PencilRuler,
  maintenance: Wrench
};

/** Section 4: what the company builds, as a bento grid of photo cards led by its most requested service. */
export function Services({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.services;
  const index = numberFormat(lang, { minimumIntegerDigits: 2 });
  return (
    <section id="services" aria-labelledby="services-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 -end-60 -z-10 size-[40rem] rounded-full bg-[radial-gradient(closest-side,var(--glow-b),transparent)]"
      />
      <div className="container-x">
        <SectionHeading id="services-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />

        <ul className="mt-16 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {services.map((service, i) => {
            const Icon = icons[service.icon];
            const featured = service.featured;
            return (
              <Reveal
                as="li"
                key={service.id}
                delay={(i % 3) * 0.07}
                className={cn('h-full', featured && 'md:col-span-2 lg:row-span-2')}
              >
                <Spotlight
                  className={cn(
                    'glass group flex h-full flex-col rounded-3xl transition-[border-color,box-shadow] duration-500 hover:border-line-strong hover:shadow-[0_30px_60px_-34px_rgb(76_29_149/0.55)]',
                    featured && 'ring-gradient'
                  )}
                >
                  <div
                    className={cn(
                      'relative overflow-hidden rounded-t-3xl',
                      featured ? 'aspect-[16/9] lg:aspect-auto lg:min-h-[17rem] lg:flex-1' : 'aspect-[16/9]'
                    )}
                  >
                    <Image
                      src={service.photo.src}
                      alt={tr(service.photo.alt, lang)}
                      placeholder="blur"
                      fill
                      sizes={featured ? '(min-width: 1024px) 52rem, (min-width: 768px) 92vw, 92vw' : '(min-width: 1024px) 26rem, (min-width: 768px) 46vw, 92vw'}
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
                      style={{ objectPosition: service.photo.position }}
                    />
                    <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/60 via-black/5 to-black/25" />
                    <div className="absolute inset-x-5 top-5 flex items-start justify-between gap-4 sm:inset-x-6">
                      {featured ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-[#f2d08f] ring-1 ring-[#e9bc68]/50 backdrop-blur-md">
                          <Sparkles aria-hidden className="size-3.5" />
                          {t.featured}
                        </span>
                      ) : (
                        <span aria-hidden className="font-display text-sm font-semibold text-white/85">
                          {index.format(i + 1)}
                        </span>
                      )}
                    </div>
                    <span
                      className={cn(
                        'absolute start-5 bottom-5 grid place-items-center rounded-2xl text-white shadow-[0_10px_30px_-10px_rgb(147_51_234/0.8)] ring-1 ring-white/25 sm:start-6',
                        'bg-linear-to-br from-[#9333ea] to-[#2563eb]',
                        featured ? 'size-14' : 'size-12'
                      )}
                    >
                      <Icon aria-hidden className={featured ? 'size-7' : 'size-[22px]'} />
                    </span>
                  </div>

                  {/* The featured card's photo takes the spare height; on the others the text does. */}
                  <div className={cn('relative flex flex-col p-6 sm:p-7', !featured && 'flex-1')}>
                    <h3 className={cn('font-display font-semibold', featured ? 'text-2xl sm:text-3xl' : 'text-xl')}>
                      {tr(service.title, lang)}
                    </h3>
                    <p
                      className={cn(
                        'mt-3 leading-relaxed text-pretty text-fg-muted',
                        featured ? 'text-base sm:text-lg' : 'text-sm'
                      )}
                    >
                      {tr(service.text, lang)}
                    </p>
                    <ul className="mt-auto flex flex-wrap gap-2 pt-6">
                      {service.tags.map((tag) => (
                        <li
                          key={tag.en}
                          className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-fg-muted"
                        >
                          {tr(tag, lang)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </Spotlight>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
