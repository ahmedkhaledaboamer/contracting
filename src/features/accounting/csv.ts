/** A parsed CSV file: the first row is taken as the header. */
export interface CsvTable {
  headers: string[];
  rows: string[][];
}

/** Parses CSV text with quoted fields, escaped quotes ("") and commas or semicolons as separators. */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const firstLine = clean.split('\n', 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      record.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      record.push(field.trim());
      records.push(record);
      record = [];
      field = '';
    } else field += ch;
  }
  if (field || record.length) {
    record.push(field.trim());
    records.push(record);
  }
  const nonEmpty = records.filter((r) => r.some((c) => c !== ''));
  return { headers: nonEmpty[0] ?? [], rows: nonEmpty.slice(1) };
}

/** Which column holds what. Amount is one signed column, or separate money-in and money-out columns. */
export interface ColumnMapping {
  date: number;
  description: number;
  reference: number;
  amount?: number;
  moneyIn?: number;
  moneyOut?: number;
}

export interface StatementRow {
  ok: boolean;
  /** Translation key of the first problem on the row. */
  error?: string;
  line: { date: string; description: string; reference: string; amount: number };
}

/** YYYY-MM-DD, or DD/MM/YYYY and DD-MM-YYYY as UAE banks export them. */
function parseDate(value: string): string | null {
  const v = value.trim();
  let y: number;
  let m: number;
  let d: number;
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dmy = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** "1,250.00", "(52.50)" and "-52.50" all read as numbers; blank reads as zero. */
function parseAmount(value: string | undefined): number | null {
  const v = (value ?? '').trim();
  if (v === '') return 0;
  const negative = /^\(.*\)$/.test(v) || v.startsWith('-');
  const digits = v
    .replace(/[()\s,]/g, '')
    .replace(/^-/, '')
    .replace(/^(AED|aed)/, '');
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  return (negative ? -1 : 1) * Number(digits);
}

export function mapStatementRows(table: CsvTable, map: ColumnMapping): StatementRow[] {
  return table.rows.map((row) => {
    const date = parseDate(row[map.date] ?? '');
    let amount: number | null;
    if (map.amount !== undefined) amount = parseAmount(row[map.amount]);
    else {
      const moneyIn = parseAmount(map.moneyIn === undefined ? '' : row[map.moneyIn]);
      const moneyOut = parseAmount(map.moneyOut === undefined ? '' : row[map.moneyOut]);
      amount = moneyIn === null || moneyOut === null ? null : moneyIn - Math.abs(moneyOut);
    }
    const line = {
      date: date ?? '',
      description: row[map.description] ?? '',
      reference: row[map.reference] ?? '',
      amount: amount === null ? 0 : Math.round(amount * 100) / 100
    };
    const error = !date
      ? 'acct.bank.rowDate'
      : amount === null
        ? 'acct.bank.rowAmount'
        : amount === 0
          ? 'acct.bank.rowZero'
          : undefined;
    return { ok: !error, error, line };
  });
}

/** Guesses the mapping from common header names; the user can change it in the preview. */
export function guessMapping(headers: string[]): ColumnMapping {
  const find = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const amount = find(/^amount$|amount \(aed\)|^value$/i);
  const moneyIn = find(/credit|deposit|money in/i);
  const moneyOut = find(/debit|withdraw|money out/i);
  return {
    date: Math.max(0, find(/date/i)),
    description: Math.max(0, find(/desc|detail|narr|particular/i)),
    reference: Math.max(0, find(/ref/i)),
    ...(amount >= 0 || moneyIn < 0
      ? { amount: Math.max(0, amount) }
      : { moneyIn, moneyOut: moneyOut >= 0 ? moneyOut : undefined })
  };
}
