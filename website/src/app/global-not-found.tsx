import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/config/site';
import { fontVariables, themeScript } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: '404 · Apexaora Contracting',
  robots: { index: false }
};

/** The page for an address that does not exist, in both languages (it has no language of its own). */
export default function GlobalNotFound() {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="relative grid min-h-dvh place-items-center overflow-hidden bg-bg p-6 font-sans text-fg antialiased">
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 size-[40rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,var(--glow-a),transparent)]"
        />
        <main className="relative text-center">
          <p className="font-display text-8xl font-semibold tracking-tight text-gradient sm:text-9xl">404</p>
          <h1 className="mt-6 font-display text-2xl font-semibold">This page is under construction, or never was.</h1>
          <p lang="ar" dir="rtl" className="mt-2 text-lg text-fg-muted">
            هذه الصفحة غير موجودة.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link
              href="/en"
              className="rounded-full bg-linear-to-r from-[#7e22ce] to-[#2563eb] px-6 py-3 text-sm font-semibold text-white"
            >
              Back to the home page
            </Link>
            <Link href="/ar" lang="ar" className="glass rounded-full px-6 py-3 text-sm font-semibold">
              العودة إلى الصفحة الرئيسية
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
