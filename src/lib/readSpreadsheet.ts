/*
 * Minimal spreadsheet reader for imports: the first sheet of an .xlsx file as rows of text.
 * An .xlsx file is a zip of XML parts; entries are either stored or deflated, and deflate is undone with the
 * browser's DecompressionStream, so no library is needed. Old binary .xls (BIFF) is not read; many devices
 * name a tab-separated or HTML-table export ".xls", and those are read as text.
 */

class SpreadsheetError extends Error {}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const input = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data as BufferSource);
      controller.close();
    }
  });
  const reader = input.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    chunks.push(chunk.value);
    length += chunk.value.length;
  }
  const out = new Uint8Array(length);
  chunks.reduce((offset, chunk) => (out.set(chunk, offset), offset + chunk.length), 0);
  return out;
}

/** Reads every entry of a zip archive by its central directory. */
async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new SpreadsheetError('spreadsheet.unreadable');
  const count = u16(bytes, end + 10);
  let offset = u32(bytes, end + 16);
  const decoder = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (u32(bytes, offset) !== 0x02014b50) throw new SpreadsheetError('spreadsheet.unreadable');
    const method = u16(bytes, offset + 10);
    const compressed = u32(bytes, offset + 20);
    const nameLength = u16(bytes, offset + 28);
    const extraLength = u16(bytes, offset + 30);
    const commentLength = u16(bytes, offset + 32);
    const local = u32(bytes, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    const data = bytes.subarray(start, start + compressed);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, await inflateRaw(data));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) =>
    code[0] === '#'
      ? String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
      : entities[code.toLowerCase()]
  );
/** All <t> text inside a fragment (a shared string or an inline string may be split into rich-text runs). */
const textOf = (fragment: string) =>
  [...fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join('');
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

/** The path of the first sheet in the workbook, from workbook.xml and its relationships. */
function firstSheetPath(files: Map<string, Uint8Array>, text: (name: string) => string | undefined): string {
  const workbook = text('xl/workbook.xml');
  const rels = text('xl/_rels/workbook.xml.rels');
  const sheetTag = workbook ? /<sheet\s[^>]*>/.exec(workbook)?.[0] : undefined;
  const relId = sheetTag ? attr(sheetTag, 'r:id') : undefined;
  const target =
    relId && rels ? [...rels.matchAll(/<Relationship\s[^>]*>/g)].find((m) => attr(m[0], 'Id') === relId) : null;
  const path = target ? attr(target[0], 'Target') : undefined;
  if (path) {
    const resolved = path.startsWith('/') ? path.slice(1) : `xl/${path}`;
    if (files.has(resolved)) return resolved;
  }
  const fallback = [...files.keys()].filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name)).sort()[0];
  if (!fallback) throw new SpreadsheetError('spreadsheet.noSheet');
  return fallback;
}

/** The first sheet of an .xlsx workbook, as rows of cell text (numbers as written in the file). */
async function readXlsxFirstSheet(data: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const files = await unzip(data instanceof Uint8Array ? data : new Uint8Array(data));
  const decoder = new TextDecoder();
  const text = (name: string) => {
    const file = files.get(name);
    return file ? decoder.decode(file) : undefined;
  };
  const shared = [...(text('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const sheet = text(firstSheetPath(files, text)) ?? '';
  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attr(rowMatch[1], 'r') ?? rows.length + 1);
    const cells: string[] = [];
    for (const cell of (rowMatch[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const head = cell[1];
      const body = cell[2] ?? '';
      const ref = attr(head, 'r');
      const index = ref ? columnIndex(ref) : cells.length;
      const type = attr(head, 't');
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const value =
        type === 's'
          ? (shared[Number(raw)] ?? '')
          : type === 'inlineStr'
            ? textOf(body)
            : type === 'b'
              ? raw === '1'
                ? 'TRUE'
                : 'FALSE'
              : decodeXml(raw ?? '');
      while (cells.length < index) cells.push('');
      cells[index] = value;
    }
    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = cells;
  }
  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

/** The byte-order mark some tools write at the start of a UTF-8 text file. */
const BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

/** Splits CSV text into rows, honouring quoted cells with commas, quotes and line breaks. */
export function parseCsv(text: string, separator = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(BOM, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === separator) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value !== ''));
}

/** Rows back to CSV text, quoting where needed, so a sheet can be shown and edited like a CSV file. */
export function toCsv(rows: string[][]): string {
  const esc = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return rows.map((row) => row.map(esc).join(',')).join('\n');
}

/** The rows of an HTML table export (some devices save these with an .xls name). */
function htmlTableRows(html: string): string[][] {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((tr) =>
      [...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((td) =>
        decodeXml(td[1].replace(/<[^>]+>/g, '')).trim()
      )
    )
    .filter((row) => row.some((cell) => cell !== ''));
}

/**
 * Reads an uploaded attendance file into rows: .xlsx (first sheet), CSV, or an ".xls" that is really text
 * (tab-separated or an HTML table). A binary .xls (BIFF) is refused with a message to save it as .xlsx or CSV.
 */
export async function readSpreadsheetRows(name: string, data: ArrayBuffer): Promise<string[][]> {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsxFirstSheet(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0)
    throw new SpreadsheetError('spreadsheet.legacyXls');
  if (/\.xlsx$/i.test(name)) throw new SpreadsheetError('spreadsheet.unreadable');
  const text = new TextDecoder().decode(bytes);
  if (/<table\b/i.test(text)) return htmlTableRows(text);
  const firstLine = text.replace(BOM, '').split(/\r?\n/, 1)[0] ?? '';
  return parseCsv(text, firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',');
}

/** An Excel date serial (days since 1899-12-30) as yyyy-mm-dd, or null when the value is not one. */
export function excelSerialDate(value: string): string | null {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const serial = Number(value);
  if (serial < 60 || serial > 2_958_465) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);
}

/** An Excel time fraction (0–1 of a day) as HH:mm, or null when the value is not one. */
export function excelSerialTime(value: string): string | null {
  if (!/^0?\.\d+$|^0$/.test(value)) return null;
  const minutes = Math.round(Number(value) * 24 * 60) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
