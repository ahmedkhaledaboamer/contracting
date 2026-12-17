import type { MetadataRoute } from 'next';
import { site } from '@/config/site';
import { getDictionary } from '@/i18n/dictionary';

/** The web app manifest: the name, colours and icon used when the site is added to a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  const { meta } = getDictionary('en');
  return {
    name: site.name,
    short_name: 'Apexaora',
    description: meta.description,
    start_url: '/en',
    display: 'browser',
    background_color: '#f6f5fb',
    theme_color: '#f6f5fb',
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' }
    ]
  };
}
