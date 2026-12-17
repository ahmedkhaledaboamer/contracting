import type { MetadataRoute } from 'next';
import { site } from '@/config/site';
import { photos, projectPhotos, servicePhotos } from '@/content/photos';
import { locales } from '@/i18n/config';

/** The photos on the page, for image search (an image sitemap). */
const images = [photos.hero, ...Object.values(servicePhotos), ...Object.values(projectPhotos)].map(
  (photo) => `${site.url}${photo.src.src}`
);

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}`]));
  return locales.map((lang) => ({
    url: `${site.url}/${lang}`,
    // When the site was last built: its content lives in the code, so it changes only with a new build.
    lastModified: process.env.BUILD_DATE,
    changeFrequency: 'monthly',
    priority: lang === 'en' ? 1 : 0.9,
    alternates: { languages },
    images
  }));
}
