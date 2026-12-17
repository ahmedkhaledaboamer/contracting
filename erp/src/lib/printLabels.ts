import JsBarcode from 'jsbarcode';
import type { ItemLabel } from '../types/operations';
import { qrDataUrl } from '../utils/finance';
import { escapeHtml, printHtml } from './exportTable';

export type LabelFormat = 'both' | 'barcode' | 'qr';

/** The barcode of a code as SVG markup (CODE128), drawn off screen. */
export function barcodeSvg(code: string): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, code, { format: 'CODE128', height: 40, width: 1.4, fontSize: 11, margin: 2 });
  } catch {
    return '';
  }
  return svg.outerHTML;
}

/** One sticker of 60 × 40 mm: the barcode and/or the QR the Scan page reads, the name and model under them. */
export function labelHtml(l: ItemLabel, name: string, format: LabelFormat): string {
  const bar = format !== 'qr' ? `<div class="bar">${barcodeSvg(l.barcode)}</div>` : '';
  const qr = format !== 'barcode' ? `<img src="${qrDataUrl(l.qr)}" alt="">` : '';
  const code = format === 'qr' ? `<b>${escapeHtml(l.barcode)}</b>` : '';
  return `<section>${qr}${bar}${code}<span>${escapeHtml(name)}</span><small>${escapeHtml(`${l.brand} ${l.model}`)}${
    l.serial ? ` · ${escapeHtml(l.sku)}` : ''
  }</small></section>`;
}

/** STR-04: prints item labels, one sticker per page, each as many times as its copies. */
export function printLabels(labels: ItemLabel[], nameOf: (l: ItemLabel) => string, format: LabelFormat, rtl: boolean) {
  const body = labels
    .flatMap((l) => Array.from({ length: Math.max(1, l.copies) }, () => labelHtml(l, nameOf(l), format)))
    .join('');
  const html = `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>labels</title><style>
    @page{size:60mm 40mm;margin:1.5mm}
    body{font:8px 'IBM Plex Sans Arabic',Inter,Arial,sans-serif;color:#000;margin:0}
    section{height:36mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1mm;text-align:center;page-break-after:always;overflow:hidden}
    section:last-child{page-break-after:auto}
    img{width:${format === 'qr' ? 22 : 14}mm;height:${format === 'qr' ? 22 : 14}mm;image-rendering:pixelated}
    .bar svg{max-width:56mm;height:auto}
    b{font:700 10px monospace;direction:ltr}span{font-weight:600}small{color:#333}
    </style></head><body>${body}</body></html>`;
  printHtml('labels', rtl, '', html);
}
