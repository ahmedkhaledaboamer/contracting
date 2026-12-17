import { Clock, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/BrandIcons';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { site } from '@/config/site';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { EnquiryForm } from './EnquiryForm';

/** Section 11: how to reach the company, and the enquiry form. */
export function Contact({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.contact;
  const channels: { Icon: LucideIcon; label: string; value: string; href?: string; ltr?: boolean; external?: boolean }[] = [
    {
      Icon: MapPin,
      label: t.visit,
      value: tr(site.address, lang),
      href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address.en)}`,
      external: true
    },
    { Icon: Phone, label: t.call, value: site.phone, href: site.phoneHref, ltr: true },
    { Icon: Mail, label: t.write, value: site.email, href: `mailto:${site.email}`, ltr: true },
    { Icon: Clock, label: t.hours, value: tr(site.hours, lang) }
  ];

  return (
    <section id="contact" aria-labelledby="contact-title" className="relative py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-1/2 -z-10 h-[30rem] w-[80rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)] opacity-80"
      />
      <div className="container-x grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
        <div>
          <SectionHeading align="start" id="contact-title" eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
          <ul className="mt-10 space-y-3">
            {channels.map(({ Icon, label, value, href, ltr, external }, i) => {
              const body = (
                <>
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br from-[#7e22ce]/20 to-[#2563eb]/20 text-brand-ink ring-1 ring-line">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs text-fg-subtle">{label}</span>
                    {/* Wraps rather than truncates: the address and hours are worth reading in full. */}
                    <span dir={ltr ? 'ltr' : undefined} className="block font-medium wrap-anywhere">
                      {value}
                    </span>
                  </span>
                </>
              );
              return (
                <Reveal as="li" key={label} delay={i * 0.06}>
                  {href ? (
                    <a
                      href={href}
                      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      className="glass flex items-center gap-4 rounded-2xl p-4 transition hover:border-line-strong hover:bg-surface-strong"
                    >
                      {body}
                    </a>
                  ) : (
                    <div className="glass flex items-center gap-4 rounded-2xl p-4">{body}</div>
                  )}
                </Reveal>
              );
            })}
          </ul>
          <Reveal delay={0.25}>
            <a
              href={`https://wa.me/${site.whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-[#25d366] px-6 py-3 text-sm font-semibold text-[#073b1c] shadow-[0_12px_30px_-12px_rgb(37_211_102/0.8)] transition hover:brightness-105"
            >
              <WhatsAppIcon className="size-5" />
              {dict.common.whatsapp}
            </a>
          </Reveal>
        </div>

        <Reveal delay={0.1} className="ring-gradient glass self-start rounded-3xl shadow-[0_40px_100px_-50px_rgb(76_29_149/0.8)]">
          <EnquiryForm lang={lang} labels={t} />
        </Reveal>
      </div>
    </section>
  );
}
