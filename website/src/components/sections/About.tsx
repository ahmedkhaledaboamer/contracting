import Image from 'next/image';
import {
  BadgeCheck,
  Building2,
  HardHat,
  Leaf,
  MapPin,
  MonitorSmartphone,
  ScanSearch,
  Target,
  Telescope,
  Users,
  type LucideIcon
} from 'lucide-react';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { Spotlight } from '@/components/ui/Spotlight';
import { values, type ValueIcon } from '@/content/company';
import { photos } from '@/content/photos';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';

const valueIcons: Record<ValueIcon, LucideIcon> = {
  safety: HardHat,
  quality: BadgeCheck,
  transparency: ScanSearch,
  digital: MonitorSmartphone,
  sustainability: Leaf,
  people: Users
};

/** Section 3: who the company is, its mission and vision, the meaning of the mark and its values. */
export function About({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.about;
  return (
    <section id="about" aria-labelledby="about-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 -start-64 -z-10 size-[36rem] rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)]"
      />
      <div className="container-x">
        <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
          <div>
            <SectionHeading align="start" id="about-title" eyebrow={t.eyebrow} title={t.title} />
            <Reveal delay={0.08}>
              <p className="mt-6 text-lg leading-relaxed text-pretty text-fg-muted">{t.body}</p>
              <p className="mt-4 leading-relaxed text-pretty text-fg-muted">{t.body2}</p>
            </Reveal>
            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                { Icon: Target, title: t.mission, text: t.missionText },
                { Icon: Telescope, title: t.vision, text: t.visionText }
              ].map(({ Icon, title, text }, i) => (
                <Reveal key={title} delay={0.12 + i * 0.08} className="glass rounded-2xl p-6">
                  <Icon aria-hidden className="size-6 text-gold" />
                  <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-fg-muted">{text}</p>
                </Reveal>
              ))}
            </div>
          </div>

          {/* The mark stays on a night background in both themes: its wordmark is silver. */}
          <Reveal delay={0.1} className="ring-gradient relative overflow-hidden rounded-[2rem] bg-[#0a0816] p-8 sm:p-12">
            <div
              aria-hidden
              className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_35%,rgb(147_51_234/0.35),transparent_70%),radial-gradient(40%_40%_at_80%_20%,rgb(37_99_235/0.3),transparent_70%)]"
            />
            <div className="relative">
              <Image
                src="/brand/logo-stacked.webp"
                alt={dict.meta.brand}
                width={900}
                height={496}
                sizes="(min-width: 1024px) 34rem, 90vw"
                className="mx-auto h-auto w-full max-w-md animate-float"
              />
              <div className="mt-10 border-t border-white/10 pt-8 text-start">
                <h3 className="font-display text-xl font-semibold text-white">{t.loopTitle}</h3>
                <p className="mt-3 leading-relaxed text-pretty text-[#c3bdda]">{t.loopText}</p>
              </div>
            </div>
          </Reveal>
        </div>

        {/* Two photos: a site and the skyline, the places the company works in. */}
        <div className="mt-16 grid grid-cols-1 gap-4 md:grid-cols-[1.6fr_1fr]">
          {[
            { photo: photos.aboutSite, caption: t.photoSite, Icon: MapPin, sizes: '(min-width: 768px) 48rem, 92vw' },
            { photo: photos.aboutSkyline, caption: t.photoCity, Icon: Building2, sizes: '(min-width: 768px) 30rem, 92vw' }
          ].map(({ photo, caption, Icon, sizes }, i) => (
            <Reveal key={caption} delay={i * 0.1}>
              <figure className="group relative h-72 overflow-hidden rounded-3xl ring-1 ring-line sm:h-96">
                <Image
                  src={photo.src}
                  alt={tr(photo.alt, lang)}
                  placeholder="blur"
                  fill
                  sizes={sizes}
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  style={{ objectPosition: photo.position }}
                />
                <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/65 via-black/5 to-transparent" />
                <figcaption className="absolute inset-x-5 bottom-5 flex items-center gap-2.5 text-sm font-semibold text-white sm:inset-x-6 sm:text-base">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur-md">
                    <Icon aria-hidden className="size-[18px] text-[#f2d08f]" />
                  </span>
                  {caption}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-24 flex items-center gap-4">
          <h3 className="font-display text-2xl font-semibold sm:text-3xl">{t.values}</h3>
          <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line-strong to-transparent rtl:bg-linear-to-l" />
        </Reveal>
        <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {values.map((value, i) => {
            const Icon = valueIcons[value.icon];
            return (
              <Reveal as="li" key={value.icon} delay={(i % 3) * 0.08} className="h-full">
                <Spotlight className="glass h-full rounded-3xl p-7 transition-colors duration-500 hover:border-line-strong">
                  <span className="relative grid size-12 place-items-center rounded-2xl bg-linear-to-br from-[#7e22ce]/25 to-[#2563eb]/25 text-brand-ink ring-1 ring-line">
                    <Icon aria-hidden className="size-[22px]" />
                  </span>
                  <h4 className="relative mt-5 font-display text-lg font-semibold">{tr(value.title, lang)}</h4>
                  <p className="relative mt-2 text-sm leading-relaxed text-fg-muted">{tr(value.text, lang)}</p>
                </Spotlight>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
