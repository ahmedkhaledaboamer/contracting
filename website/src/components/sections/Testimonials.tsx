import { SectionHeading } from '@/components/ui/SectionHeading';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { TestimonialCarousel } from './TestimonialCarousel';

/** Section 10: what clients say. */
export function Testimonials({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.testimonials;
  return (
    <section id="testimonials" aria-labelledby="testimonials-title" className="relative overflow-hidden py-24 sm:py-32">
      <div className="container-x">
        <SectionHeading id="testimonials-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
        <TestimonialCarousel lang={lang} labels={t} />
      </div>
    </section>
  );
}
