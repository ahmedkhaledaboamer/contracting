import { NextResponse, type NextRequest } from 'next/server';
import { defaultLocale, isLocale, localeCookie, locales } from './i18n/config';

/** The first supported language of an Accept-Language header, by quality ("ar-AE,ar;q=0.9,en;q=0.8"). */
function fromHeader(header: string | null) {
  const ranked = (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().split(';');
      const q = rest.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { lang: tag.toLowerCase().split('-')[0], q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .filter((x) => x.lang)
    .sort((a, b) => b.q - a.q);
  return ranked.map((r) => r.lang).find(isLocale);
}

/** A path without a language goes to the one chosen last, else the browser's, else English. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const saved = request.cookies.get(localeCookie)?.value;
  const locale = isLocale(saved) ? saved : (fromHeader(request.headers.get('accept-language')) ?? defaultLocale);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything but Next.js internals and files (icons, images, sitemap.xml, robots.txt…).
  matcher: ['/((?!_next|api|.*\\..*).*)']
};
