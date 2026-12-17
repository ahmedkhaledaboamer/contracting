import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { BeforeAfterSlider } from './BeforeAfterSlider';

/** Section 6: a site before work starts and after handover, compared with a slider. */
export function BeforeAfter({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.beforeAfter;
  return (
    <section id="before-after" aria-labelledby="before-after-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/4 -start-56 -z-10 size-[36rem] rounded-full bg-[radial-gradient(closest-side,var(--glow-b),transparent)]"
      />
      <div className="container-x">
        <SectionHeading id="before-after-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
        <Reveal delay={0.1}>
          <BeforeAfterSlider lang={lang} labels={t} />
        </Reveal>
      </div>
    </section>
  );
}
