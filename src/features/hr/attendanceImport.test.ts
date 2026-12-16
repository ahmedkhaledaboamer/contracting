import { describe, expect, it } from 'vitest';
import { confirmAttendanceImport, previewAttendanceImport } from './attendanceImport';
import { readSpreadsheetRows } from '../../lib/readSpreadsheet';

const mapping = { employee: 'employee', date: 'date', checkIn: 'in', checkOut: 'out', status: 'status' };
const employees = [
  { id: 'emp-1', email: 'one@example.com' },
  { id: 'emp-2', email: 'two@example.com' }
];

/** A tiny real .xlsx (zip of XML parts, deflated like Excel writes it) for the reader. */
async function xlsx(sheetXml: string, sharedStrings: string[]): Promise<ArrayBuffer> {
  const ns = 'http://schemas.openxmlformats.org';
  const parts: [string, string][] = [
    [
      'xl/workbook.xml',
      `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Attendance" sheetId="1" r:id="rId3"/></sheets></workbook>`
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId3" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet7.xml"/></Relationships>`
    ],
    [
      'xl/sharedStrings.xml',
      `<sst>${sharedStrings.map((s) => `<si><t>${s.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`
    ],
    ['xl/worksheets/sheet7.xml', `<worksheet><sheetData>${sheetXml}</sheetData></worksheet>`]
  ];
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [index, [name, text]] of parts.entries()) {
    const nameBytes = encoder.encode(name);
    const raw = encoder.encode(text);
    // Deflate the parts like Excel does, but store one uncompressed: the reader handles both.
    const method = index === 2 ? 0 : 8;
    const data = method === 8 ? await deflateRaw(raw) : raw;
    const local = new Uint8Array(30);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(8, method, true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, raw.length, true);
    l.setUint16(26, nameBytes.length, true);
    const dir = new Uint8Array(46);
    const d = new DataView(dir.buffer);
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(10, method, true);
    d.setUint32(20, data.length, true);
    d.setUint32(24, raw.length, true);
    d.setUint16(28, nameBytes.length, true);
    d.setUint32(42, offset, true);
    chunks.push(local, nameBytes, data);
    central.push(dir, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const size = central.reduce((sum, b) => sum + b.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, parts.length, true);
  e.setUint16(10, parts.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const file = new Uint8Array(all.reduce((sum, b) => sum + b.length, 0));
  all.reduce((at, b) => (file.set(b, at), at + b.length), 0);
  return file.buffer;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const reader = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(bytes as BufferSource);
      controller.close();
    }
  })
    .pipeThrough(new CompressionStream('deflate-raw'))
    .getReader();
  const parts: Uint8Array[] = [];
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) parts.push(chunk.value);
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

describe('attendance import preview', () => {
  it('reports validation errors per row and imports only valid rows', () => {
    const preview = previewAttendanceImport(
      'employee,date,in,out,status\nemp-1,2026-11-16,09:10,17:00,late\nmissing,bad,25:10,,unknown',
      mapping,
      employees,
      'csv'
    );
    expect(preview).toMatchObject({ valid: 1, rejected: 1, duplicates: 0 });
    expect(preview.rows[1].errors).toEqual(
      expect.arrayContaining([
        'attendance.import.unknownEmployee',
        'attendance.import.invalidDate',
        'attendance.import.invalidStatus',
        'attendance.import.invalidTime'
      ])
    );
    const imported = confirmAttendanceImport(preview, 1);
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({ source: 'csv', deductionStatus: 'pending', status: 'late' });
  });

  it('reads the first sheet of an .xlsx file and previews accepted, rejected and duplicate rows', async () => {
    // Shared strings: 0 employee, 1 date, 2 in, 3 out, 4 status, 5 emp-1, 6 Late, 7 present, 8 ghost, 9 emp-2
    const shared = ['employee', 'date', 'in', 'out', 'status', 'emp-1', 'Late', 'present', 'ghost', 'emp-2'];
    const cell = (ref: string, v: string | number, s = false) =>
      s ? `<c r="${ref}" t="s"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`;
    const sheet = [
      `<row r="1">${[0, 1, 2, 3, 4].map((v, i) => cell(`${'ABCDE'[i]}1`, v, true)).join('')}</row>`,
      // Excel date serial 46342 = 2026-11-16; 0.40625 = 09:45; 0.7083333 = 17:00
      `<row r="2">${cell('A2', 5, true)}${cell('B2', 46342)}${cell('C2', 0.40625)}${cell('D2', 0.7083333333)}${cell('E2', 6, true)}</row>`,
      `<row r="3">${cell('A3', 8, true)}${cell('B3', 46342)}${cell('E3', 7, true)}</row>`,
      `<row r="4">${cell('A4', 5, true)}${cell('B4', 46342)}${cell('C4', 0.375)}${cell('E4', 7, true)}</row>`,
      `<row r="5">${cell('A5', 9, true)}${cell('B5', 46341)}${cell('E5', 7, true)}</row>`,
      `<row r="6"><c r="A6" t="inlineStr"><is><t>emp-2</t></is></c>${cell('B6', 46342)}${cell('E6', 7, true)}</row>`
    ].join('');
    const rows = await readSpreadsheetRows('attendance.xlsx', await xlsx(sheet, shared));
    expect(rows[0]).toEqual(['employee', 'date', 'in', 'out', 'status']);
    expect(rows[1]).toEqual(['emp-1', '46342', '0.40625', '0.7083333333', 'Late']);

    const existing = [{ employeeId: 'emp-2', date: '2026-11-15T00:00:00.000Z' }];
    const preview = previewAttendanceImport(rows, mapping, employees, 'excel', existing);
    expect(preview).toMatchObject({ valid: 2, rejected: 1, duplicates: 2 });
    expect(preview.rows[0].record).toMatchObject({
      employeeId: 'emp-1',
      date: '2026-11-16T00:00:00.000Z',
      checkIn: '09:45',
      checkOut: '17:00',
      status: 'late',
      source: 'excel',
      deductionStatus: 'pending'
    });
    expect(preview.rows[1].errors).toContain('attendance.import.unknownEmployee');
    expect(preview.rows[2]).toMatchObject({ duplicate: 'inFile', record: undefined });
    expect(preview.rows[3]).toMatchObject({ duplicate: 'existing', record: undefined });
    expect(preview.rows[4].record).toMatchObject({ employeeId: 'emp-2', source: 'excel' });
    expect(confirmAttendanceImport(preview, 2).map((r) => r.employeeId)).toEqual(['emp-1', 'emp-2']);
  });

  it('refuses an old binary .xls and reads a tab-separated .xls export', async () => {
    const binary = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]).buffer;
    await expect(readSpreadsheetRows('old.xls', binary)).rejects.toThrow('spreadsheet.legacyXls');
    const text = new TextEncoder().encode(
      'employee\tdate\tin\tout\tstatus\nemp-1\t2026-11-16\t9:05:00\t17:00\tpresent'
    );
    const rows = await readSpreadsheetRows('device.xls', text.buffer as ArrayBuffer);
    const preview = previewAttendanceImport(rows, mapping, employees, 'biometric');
    expect(preview.rows[0].record).toMatchObject({ checkIn: '09:05', source: 'biometric' });
  });
});
