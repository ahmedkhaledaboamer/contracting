import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { locales } from '@/i18n/config';

export const alt = 'Apexaora Contracting · Building a Better Tomorrow';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

// Read once, when the module loads, so the image can be built ahead of time.
const mark = await readFile(join(process.cwd(), 'public/brand/logo-mark.png'));

/** The picture shown when the site is shared (the brand line is Latin in both languages). */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#07060f',
          backgroundImage:
            'radial-gradient(circle at 30% 20%, rgba(147,51,234,0.45), transparent 55%), radial-gradient(circle at 75% 70%, rgba(37,99,235,0.35), transparent 55%)',
          color: '#f4f2fb'
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain <img>. */}
        <img src={`data:image/png;base64,${mark.toString('base64')}`} width={460} height={181} alt="" />
        <div style={{ marginTop: 28, fontSize: 72, fontWeight: 600, letterSpacing: 22 }}>APEXAORA</div>
        <div style={{ marginTop: 6, fontSize: 26, letterSpacing: 20, color: '#e9bc68' }}>CONTRACTING</div>
        <div
          style={{
            marginTop: 40,
            display: 'flex',
            fontSize: 28,
            color: '#c3bdda',
            borderTop: '1px solid rgba(233,188,104,0.5)',
            paddingTop: 22
          }}
        >
          Building construction · Fit-out · Infrastructure · UAE
        </div>
      </div>
    ),
    size
  );
}
