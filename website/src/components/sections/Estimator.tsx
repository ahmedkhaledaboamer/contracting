import { SectionHeading } from '@/components/ui/SectionHeading';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { EstimatorTool } from './EstimatorTool';

/** Section 8: the instant estimator, which also fills in the enquiry form. */
export function Estimator({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.estimator;
  return (
    <section id="estimator" aria-labelledby="estimator-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/4 left-1/2 -z-10 h-[38rem] w-[70rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)] opacity-70"
      />
      <div className="container-x">
        <SectionHeading
          id="estimator-title"
          eyebrow={t.eyebrow}
          title={<span className="text-gradient">{t.title}</span>}
          subtitle={t.subtitle}
        />
        <EstimatorTool lang={lang} labels={t} />
      </div>
    </section>
  );
}
