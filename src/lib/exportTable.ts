import { letterhead } from '../config/brand';

export interface TableExport {
  name: string;
  title: string;
  rtl: boolean;
  headers: string[];
  rows: (string | number)[][];
}

/** SEC-05: one export (a table, the dashboard or a printed document), as the audit log records it. */
export interface ExportEvent {
  name: string;
  format: 'csv' | 'xlsx' | 'print';
  /** Data rows exported; null for a printed document. */
  rows: number | null;
}

let exportListener: ((e: ExportEvent) => void) | null = null;

/** The app logs every export through this (App.tsx); tests and tools that leave it unset export without logging. */
export function onExport(listener: ((e: ExportEvent) => void) | null) {
  exportListener = listener;
}

function logged(e: ExportEvent) {
  try {
    exportListener?.(e);
  } catch {
    // Logging must never stop the file the user asked for.
  }
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * A text that a spreadsheet would run as a formula (=, +, -, @) is written with a leading apostrophe, so opening an
 * export never runs what someone typed into a name or a note. Plain figures and phone numbers stay as they are.
 */
export function csvText(value: unknown): string {
  const text = String(value ?? '');
  const runs = /^[\s]*[=+\-@]/.test(text) && !/^[\s\d+\-.,()%]*$/.test(text);
  return runs ? `'${text}` : text;
}

export function exportCsv({ name, headers, rows }: TableExport) {
  const esc = (v: unknown) => `"${csvText(v).replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  download(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
  logged({ name, format: 'csv', rows: rows.length });
}

/* A real .xlsx is just a zip of XML parts; a stored (uncompressed) zip needs no library. */

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: [string, string][]): Blob {
  const enc = new TextEncoder();
  const u16 = (n: number) => [n & 255, (n >>> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = enc.encode(path);
    const data = enc.encode(text);
    const crc = crc32(data);
    const common = [
      ...u16(20),
      ...u16(0x0800),
      ...u16(0),
      ...u16(0),
      ...u16(0x21),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(name.length),
      ...u16(0)
    ];
    const local = new Uint8Array([...u32(0x04034b50), ...common]);
    parts.push(local, name, data);
    central.push(
      new Uint8Array([
        ...u32(0x02014b50),
        ...u16(20),
        ...common,
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u32(0),
        ...u32(offset)
      ]),
      name
    );
    offset += local.length + name.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(files.length),
    ...u16(files.length),
    ...u32(size),
    ...u32(offset),
    ...u16(0)
  ]);
  return new Blob([...parts, ...central, end] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

const xml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function columnName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function exportXlsx({ name, rtl, headers, rows }: TableExport) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const cell = (v: string | number, c: number, r: number) => {
    const ref = `${columnName(c)}${r}`;
    return typeof v === 'number' && Number.isFinite(v)
      ? `<c r="${ref}"><v>${v}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v ?? ''))}</t></is></c>`;
  };
  const sheetRows = [headers, ...rows]
    .map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, c, r + 1)).join('')}</row>`)
    .join('');
  const ns = 'http://schemas.openxmlformats.org';
  const blob = zip([
    [
      '[Content_Types].xml',
      `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
    ],
    [
      '_rels/.rels',
      `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ],
    [
      'xl/workbook.xml',
      `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    ],
    [
      'xl/worksheets/sheet1.xml',
      `${head}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}/></sheetViews><sheetData>${sheetRows}</sheetData></worksheet>`
    ]
  ]);
  download(blob, `${name}.xlsx`);
  logged({ name, format: 'xlsx', rows: rows.length });
}

/*
 * The letterhead on every page: its header, footer and watermark are fixed to the page (the browser repeats them),
 * and the content sits in a table whose head and foot keep the same room free at the top and bottom of each page.
 * The heights follow the images (2000 × 267 and 2475 × 258) at the full width of the page.
 */
const letterheadCss = `@page{margin:0}body{margin:0}
    .lh{position:fixed;left:0;width:100%;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .lh-top{top:0}.lh-bottom{bottom:0}.lh-mark{top:50%;left:8%;width:84%;transform:translateY(-50%);opacity:.5;z-index:-1}
    td.lh-cell{border:0;padding:0}.lh-body tr{break-inside:avoid}
    .lh-head{height:calc(13.35vw + 4mm)}.lh-foot{height:calc(10.43vw + 4mm)}.lh-body{padding:0 14mm}`;

function onLetterhead(body: string): string {
  if (!letterhead) return body;
  const img = (src: string, place: string) =>
    `<img class="lh ${place}" src="${xml(new URL(src, window.location.href).href)}" alt="">`;
  return (
    img(letterhead.watermark, 'lh-mark') +
    img(letterhead.header, 'lh-top') +
    img(letterhead.footer, 'lh-bottom') +
    `<table><thead><tr><td class="lh-cell"><div class="lh-head"></div></td></tr></thead>` +
    `<tbody><tr><td class="lh-cell"><div class="lh-body">${body}</div></td></tr></tbody>` +
    `<tfoot><tr><td class="lh-cell"><div class="lh-foot"></div></td></tr></tfoot></table>`
  );
}

/** The whole printed page: the document on the letterhead. */
export function printPage(title: string, rtl: boolean, body: string): string {
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${xml(title)}</title><style>
    body{font:12px 'IBM Plex Sans Arabic',Inter,Arial,sans-serif;color:#111118;margin:24px}
    h1{font-size:16px;margin:0 0 12px}table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #d5d7dd;padding:5px 7px;text-align:start}th{background:#f3f4f6}
    p{margin:4px 0}.total{font-weight:600}
    ${letterhead ? letterheadCss : ''}</style></head><body>${onLetterhead(body)}</body></html>`;
}

/**
 * Prints an HTML document on the letterhead through a hidden iframe, so "Save as PDF" contains only that content.
 * `html` replaces the letterhead page (a label, say).
 */
export function printHtml(title: string, rtl: boolean, body: string, html = printPage(title, rtl, body)) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) return;
  doc.open();
  doc.write(html);
  doc.close();
  logged({ name: title, format: 'print', rows: null });
  win.addEventListener('afterprint', () => frame.remove(), { once: true });
  // The letterhead and any logo or QR code are there before it prints; one that fails to load never stops it.
  void Promise.all([...doc.images].map((image) => image.decode().catch(() => undefined))).then(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        win.focus();
        win.print();
      })
    )
  );
}

export function printTable({ title, rtl, headers, rows }: TableExport) {
  const th = headers.map((h) => `<th>${xml(h)}</th>`).join('');
  const tr = rows.map((r) => `<tr>${r.map((v) => `<td>${xml(String(v ?? ''))}</td>`).join('')}</tr>`).join('');
  printHtml(title, rtl, `<h1>${xml(title)}</h1><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`);
}

export const escapeHtml = xml;
