import { IBM_Plex_Sans_Arabic, Inter, Readex_Pro } from 'next/font/google';
import { cn } from '@/lib/cn';

/*
 * Body text: Inter for Latin, IBM Plex Sans Arabic for Arabic. Headings: Readex Pro, which covers both.
 *
 * None is preloaded. Both languages share one layout, so a preload would apply to both: the English page would fetch
 * the Arabic files and the other way round, all at top priority, ahead of the hero photo and holding back the first
 * paint. Without preloading, the browser fetches only the files the page's text uses, and shows the text at once in
 * a fallback that next/font sizes to match, so nothing moves when the font arrives. On a first visit the preloader
 * covers that moment; after that the fonts come from the cache.
 */
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap', preload: false });
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  // The weights the site uses (no bold text).
  weight: ['400', '500', '600'],
  variable: '--font-plex-arabic',
  display: 'swap',
  preload: false
});
const readex = Readex_Pro({ subsets: ['latin', 'arabic'], variable: '--font-readex', display: 'swap', preload: false });

/** The classes that define the font variables; set on <html>. */
export const fontVariables = cn(inter.variable, plexArabic.variable, readex.variable);

/** Restores the dark theme before the first paint, so a visitor who chose it never sees a light flash. */
export const themeScript = `try{if(localStorage.getItem('apx-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;
