import { SectionHeading } from '@/components/ui/SectionHeading';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { ProjectGallery } from './ProjectGallery';

/** Section 5: featured projects, filtered by type, each with a details dialog. */
export function Projects({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.projects;
  return (
    <section id="projects" aria-labelledby="projects-title" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHeading id="projects-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
        <ProjectGallery lang={lang} labels={t} />
      </div>
    </section>
  );
}
