import { SectionHeading } from '@/components/ui/SectionHeading';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { ProcessStepper } from './ProcessStepper';

/** Section 7: the seven steps from enquiry to handover and beyond. */
export function Process({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.process;
  return (
    <section id="process" aria-labelledby="process-title" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHeading id="process-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
        <ProcessStepper lang={lang} labels={t} />
      </div>
    </section>
  );
}
