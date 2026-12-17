import { Counter } from '@/components/ui/Counter';
import { Marquee } from '@/components/ui/Marquee';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { sectors, stats } from '@/content/company';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';

/** Section 2: the track record in numbers, and the sectors the company builds for. */
export function Stats({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  return (
    <section id="stats" aria-labelledby="stats-title" className="relative py-20 sm:py-28">
      <div className="container-x">
        <SectionHeading id="stats-title" eyebrow={dict.stats.eyebrow} title={dict.stats.title} />

        <Reveal className="ring-gradient mt-14 overflow-hidden rounded-3xl shadow-[0_30px_80px_-40px_rgb(76_29_149/0.6)]">
          <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((stat, i) => (
              <div
                key={i}
                className="flex flex-col items-center bg-bg-elevated px-4 py-9 text-center last:col-span-2 sm:px-6 sm:last:col-span-1"
              >
                <dt className="order-last mt-3 text-sm text-fg-muted">{tr(stat.label, lang)}</dt>
                <dd className="font-display text-4xl font-semibold tracking-tight sm:text-5xl rtl:tracking-normal">
                  <span className="text-gradient">
                    <Counter value={stat.value} decimals={stat.decimals} locale={lang} />
                    {tr(stat.suffix, lang)}
                    {stat.unit && tr(stat.unit, lang) && (
                      <span className="ms-1.5 text-[0.5em] tracking-normal">{tr(stat.unit, lang)}</span>
                    )}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>

        <Reveal delay={0.1} className="mt-14">
          <h3 className="text-center text-sm font-medium text-fg-subtle">{dict.stats.sectors}</h3>
          <div className="mt-5">
            <Marquee items={sectors.map((s) => tr(s, lang))} rtl={lang === 'ar'} />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
