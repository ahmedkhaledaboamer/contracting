import { Activity, ClipboardList, FolderCheck, KeyRound, LockKeyhole, Receipt, ShieldCheck, type LucideIcon } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { site } from '@/config/site';
import { portalFeatures } from '@/content/testimonials';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { PortalMock } from './PortalMock';

const icons: Record<(typeof portalFeatures)[number]['icon'], LucideIcon> = {
  progress: Activity,
  reports: ClipboardList,
  payments: Receipt,
  safety: ShieldCheck,
  documents: FolderCheck,
  handover: KeyRound
};

/** Section 9: the client portal, with a live preview of what a client sees. */
export function Portal({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.portal;
  return (
    <section id="portal" aria-labelledby="portal-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 -end-40 -z-10 size-[42rem] rounded-full bg-[radial-gradient(closest-side,var(--glow-b),transparent)]"
      />
      <div className="container-x grid grid-cols-1 items-center gap-14 lg:grid-cols-[1fr_1.12fr] lg:gap-16">
        <div>
          <SectionHeading align="start" id="portal-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
          <ul className="mt-10 grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
            {portalFeatures.map((feature, i) => {
              const Icon = icons[feature.icon];
              return (
                <Reveal as="li" key={feature.icon} delay={i * 0.05} className="flex gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-brand-ink">
                    <Icon aria-hidden className="size-[18px]" />
                  </span>
                  <span>
                    <span className="block font-semibold">{tr(feature.title, lang)}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-fg-muted">{tr(feature.text, lang)}</span>
                  </span>
                </Reveal>
              );
            })}
          </ul>
          <Reveal delay={0.2} className="mt-10 flex flex-wrap gap-3">
            {site.portalUrl ? (
              <>
                <ButtonLink href={site.portalUrl} arrow>
                  <LockKeyhole aria-hidden className="size-4" />
                  {t.login}
                </ButtonLink>
                <ButtonLink href="#contact" variant="secondary">
                  {t.request}
                </ButtonLink>
              </>
            ) : (
              <ButtonLink href="#contact" arrow>
                {t.request}
              </ButtonLink>
            )}
          </Reveal>
        </div>
        <Reveal delay={0.1}>
          <PortalMock lang={lang} labels={t} />
        </Reveal>
      </div>
    </section>
  );
}
