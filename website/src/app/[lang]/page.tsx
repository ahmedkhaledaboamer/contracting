import { notFound } from 'next/navigation';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { BackToTop, ScrollProgress } from '@/components/layout/ScrollProgress';
import { WhatsAppButton } from '@/components/layout/WhatsAppButton';
import { About } from '@/components/sections/About';
import { BeforeAfter } from '@/components/sections/BeforeAfter';
import { Contact } from '@/components/sections/Contact';
import { Estimator } from '@/components/sections/Estimator';
import { Hero } from '@/components/sections/Hero';
import { Portal } from '@/components/sections/Portal';
import { Process } from '@/components/sections/Process';
import { Projects } from '@/components/sections/Projects';
import { Services } from '@/components/sections/Services';
import { Stats } from '@/components/sections/Stats';
import { Testimonials } from '@/components/sections/Testimonials';
import { site } from '@/config/site';
import { photos } from '@/content/photos';
import { services } from '@/content/services';
import { isLocale, tr } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionary';

const navIds = ['about', 'services', 'projects', 'process', 'estimator', 'portal', 'contact'] as const;

export default async function Home({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const nav = navIds.map((id) => ({ id, label: dict.nav[id] }));

  // What search engines read about the company, the site and this page (schema.org), linked by their @id.
  const pageUrl = `${site.url}/${lang}`;
  const ids = { company: `${site.url}/#organization`, website: `${site.url}/#website`, page: `${pageUrl}#webpage` };
  const heroImage = `${site.url}${photos.hero.src.src}`;
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'GeneralContractor',
        '@id': ids.company,
        name: dict.meta.brand,
        ...(dict.meta.brand !== site.name && { alternateName: site.name }),
        slogan: 'Building a Better Tomorrow',
        description: dict.meta.description,
        url: pageUrl,
        logo: { '@type': 'ImageObject', url: `${site.url}/brand/logo-full.webp` },
        image: [heroImage, `${site.url}/brand/logo-stacked.webp`],
        telephone: site.phone,
        email: site.email,
        address: { '@type': 'PostalAddress', ...site.postalAddress },
        areaServed: { '@type': 'Country', name: 'United Arab Emirates' },
        openingHours: site.openingHours,
        knowsLanguage: ['en', 'ar'],
        // The services, each as an offer: what search engines match against "fit-out company in Dubai" and the like.
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: dict.nav.services,
          itemListElement: services.map((service) => ({
            '@type': 'Offer',
            itemOffered: { '@type': 'Service', name: tr(service.title, lang), description: tr(service.text, lang) }
          }))
        },
        // The company's profiles, once their addresses are set in site.ts.
        ...(Object.values(site.social).some(Boolean) && { sameAs: Object.values(site.social).filter(Boolean) })
      },
      {
        '@type': 'WebSite',
        '@id': ids.website,
        url: site.url,
        name: dict.meta.brand,
        inLanguage: ['en', 'ar'],
        publisher: { '@id': ids.company }
      },
      {
        '@type': 'WebPage',
        '@id': ids.page,
        url: pageUrl,
        name: dict.meta.title,
        description: dict.meta.description,
        inLanguage: lang,
        isPartOf: { '@id': ids.website },
        about: { '@id': ids.company },
        primaryImageOfPage: { '@type': 'ImageObject', url: heroImage }
      }
    ]
  };

  return (
    <>
      <ScrollProgress />
      <a href="#main" className="skip-link">
        {dict.common.skip}
      </a>
      <Header
        lang={lang}
        nav={nav}
        labels={{
          home: dict.common.home,
          getQuote: dict.common.getQuote,
          menu: dict.common.menu,
          close: dict.common.close,
          otherLanguage: dict.common.otherLanguage,
          switchLanguage: dict.common.switchLanguage,
          toLight: dict.common.toLight,
          toDark: dict.common.toDark
        }}
      />
      <main id="main" tabIndex={-1} className="focus:outline-none">
        <Hero lang={lang} dict={dict} />
        <Stats lang={lang} dict={dict} />
        <About lang={lang} dict={dict} />
        <Services lang={lang} dict={dict} />
        <Projects lang={lang} dict={dict} />
        <BeforeAfter lang={lang} dict={dict} />
        <Process lang={lang} dict={dict} />
        <Estimator lang={lang} dict={dict} />
        <Portal lang={lang} dict={dict} />
        <Testimonials lang={lang} dict={dict} />
        <Contact lang={lang} dict={dict} />
      </main>
      <Footer lang={lang} dict={dict} nav={nav} />
      <BackToTop label={dict.common.backToTop} />
      <WhatsAppButton label={dict.common.whatsapp} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
    </>
  );
}
