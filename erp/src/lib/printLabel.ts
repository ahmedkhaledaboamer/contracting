import { qrDataUrl } from '../utils/finance';
import { escapeHtml, printHtml } from './exportTable';

/** Prints a 60 × 40 mm sticker: the code as a QR the Scan page reads, with the name under it. */
export function printLabel(code: string, name: string, rtl: boolean) {
  const html = `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escapeHtml(code)}</title><style>
    @page{size:60mm 40mm;margin:2mm}
    body{font:9px 'IBM Plex Sans Arabic',Inter,Arial,sans-serif;color:#000;margin:0;text-align:center}
    img{width:22mm;height:22mm;image-rendering:pixelated}b{display:block;font:700 11px monospace;direction:ltr}
    </style></head><body><img src="${qrDataUrl(code)}" alt=""><b>${escapeHtml(code)}</b>${escapeHtml(name)}</body></html>`;
  printHtml(code, rtl, '', html);
}
