import path from 'node:path';
import type { NextConfig } from 'next';

// The site lives in website/ of the same repository as the ERP, which has its own package-lock.json one level up.
// Pin the root to this folder, or Next.js takes the ERP's folder for it.
const root = path.resolve(import.meta.dirname);

const nextConfig: NextConfig = {
  outputFileTracingRoot: root,
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The footer's copyright year, fixed when the site is built (pages are prerendered).
  // BUILD_DATE: when the content last changed, for the sitemap.
  env: { BUILD_YEAR: String(new Date().getFullYear()), BUILD_DATE: new Date().toISOString() },
  experimental: {
    // One 404 page for every unknown address (the root layout sits under [lang]).
    globalNotFound: true
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    // Resized images are kept for 31 days (the default is 4 hours). Photos imported from src/assets have hashed
    // addresses anyway; this covers the files in public/, which change rarely.
    minimumCacheTTL: 2678400
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
        ]
      }
    ];
  },
  turbopack: {
    root,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css'
      }
    }
  }
};

export default nextConfig;
