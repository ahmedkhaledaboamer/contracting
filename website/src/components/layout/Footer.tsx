import { Mail, MapPin, Phone } from 'lucide-react';
import { site } from '@/config/site';
import { services } from '@/content/services';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { InstagramIcon, LinkedInIcon, XIcon, YouTubeIcon } from '@/components/ui/BrandIcons';
import { Logo } from './Logo';

const year = process.env.BUILD_YEAR;

export function Footer({ lang, dict, nav }: { lang: Locale; dict: Dictionary; nav: { id: string; label: string }[] }) {
  // Only the links that have an address (see site.ts).
  const social = [
    { href: site.social.linkedin, label: 'LinkedIn', Icon: LinkedInIcon },
    { href: site.social.instagram, label: 'Instagram', Icon: InstagramIcon },
    { href: site.social.x, label: 'X', Icon: XIcon },
    { href: site.social.youtube, label: 'YouTube', Icon: YouTubeIcon }
  ].filter((link) => link.href);
  const legal = [
    { href: site.legal.privacy, label: dict.footer.privacy },
    { href: site.legal.terms, label: dict.footer.terms }
  ].filter((link) => link.href);
  return (
    <footer className="relative overflow-hidden border-t border-line">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-px h-px bg-linear-to-r from-transparent via-gold/60 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)]"
      />
      <div className="container-x relative grid grid-cols-1 gap-12 py-16 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div>
          <Logo />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-fg-muted">{dict.footer.tagline}</p>
          <p className="mt-2 font-display text-sm font-medium text-gold">Building a Better Tomorrow</p>
          {social.length > 0 && (
            <ul className="mt-6 flex gap-2">
              {social.map(({ href, label, Icon }) => (
                <li key={label}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="grid size-10 place-items-center rounded-full border border-line text-fg-muted transition hover:border-line-strong hover:text-fg"
                  >
                    <Icon className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label={dict.footer.explore}>
          <h2 className="text-sm font-semibold text-fg">{dict.footer.explore}</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {nav.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="text-fg-muted transition hover:text-fg">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-semibold text-fg">{dict.footer.services}</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {services.map((s) => (
              <li key={s.id}>
                <a href="#services" className="text-fg-muted transition hover:text-fg">
                  {tr(s.title, lang)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-fg">{dict.footer.contact}</h2>
          <ul className="mt-4 space-y-3.5 text-sm text-fg-muted">
            <li className="flex gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              {tr(site.address, lang)}
            </li>
            <li className="flex gap-3">
              <Phone className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <a href={site.phoneHref} dir="ltr" className="transition hover:text-fg">
                {site.phone}
              </a>
            </li>
            <li className="flex gap-3">
              <Mail className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <a href={`mailto:${site.email}`} className="transition hover:text-fg">
                {site.email}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-x flex flex-col gap-3 py-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {dict.meta.brand}. {dict.footer.rights}
          </p>
          {legal.length > 0 && (
            <ul className="flex gap-5">
              {legal.map(({ href, label }) => (
                <li key={label}>
                  <a href={href} className="transition hover:text-fg">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
}
