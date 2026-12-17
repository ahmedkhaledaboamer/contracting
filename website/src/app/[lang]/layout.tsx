import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { Preloader } from '@/components/layout/Preloader';
import { SmoothScroll } from '@/components/layout/SmoothScroll';
import { MotionProvider } from '@/components/MotionProvider';
import { site } from '@/config/site';
import { dirOf, isLocale, locales } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionary';
import { introScript } from '@/lib/intro';
import { revealScript } from '@/lib/reveal';
import { fontVariables, themeScript } from '../fonts';
import 'lenis/dist/lenis.css';
import '../globals.css';

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  const metadataBase = new URL(site.url);
  if (!isLocale(lang)) return { metadataBase };
  const { meta } = getDictionary(lang);
  return {
    metadataBase,
    title: { default: meta.title, template: `%s · ${meta.brand}` },
    description: meta.description,
    applicationName: meta.brand,
    alternates: {
      canonical: `/${lang}`,
      languages: { en: '/en', ar: '/ar', 'x-default': '/en' }
    },
    openGraph: {
      type: 'website',
      url: `/${lang}`,
      siteName: meta.brand,
      title: meta.title,
      description: meta.description,
      locale: lang === 'ar' ? 'ar_AE' : 'en_AE',
      alternateLocale: lang === 'ar' ? 'en_AE' : 'ar_AE'
    },
    twitter: { card: 'summary_large_image', title: meta.title, description: meta.description },
    // Lets search engines show large photo previews and full-length snippets.
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 }
    },
    // The code Google Search Console gives to prove the site is yours (see README, Settings).
    ...(process.env.GOOGLE_SITE_VERIFICATION && { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }),
    formatDetection: { telephone: false, email: false, address: false }
  };
}

export const viewport: Viewport = {
  themeColor: '#f6f5fb',
  colorScheme: 'light dark'
};

export default async function RootLayout({ children, params }: LayoutProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      // Light is the default; the theme script may add `dark` before React hydrates.
      suppressHydrationWarning
      className={fontVariables}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + introScript + revealScript }} />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-fg antialiased">
        <Preloader tagline={getDictionary(lang).preloader.tagline} />
        <SmoothScroll />
        {/* Clips the decorative glows that reach past the edges (on <body> the browser would hand this to the
            viewport, where it no longer clips, and Arabic pages could scroll sideways). */}
        <div className="overflow-x-clip">
          <MotionProvider>{children}</MotionProvider>
        </div>
      </body>
    </html>
  );
}
