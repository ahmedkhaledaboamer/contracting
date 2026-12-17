import path from 'node:path';
import type { NextConfig } from 'next';

// The site is the website/ folder of a repository that holds other apps too. Pin the root to this folder, so that
// Next.js never takes a folder above it (one with another lockfile) for the project's root.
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
