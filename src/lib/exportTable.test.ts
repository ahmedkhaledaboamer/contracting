import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { csvText, exportCsv, exportXlsx, onExport, type ExportEvent } from './exportTable';
import { exportLog } from '../features/alerts/engine';
import { EXTERNAL_ROLES, mayCall } from './accessPolicy';
import { roles } from './permissions';

const table = {
  name: 'invoices',
  title: 'Invoices',
  rtl: false,
  headers: ['Code', 'Total'],
  rows: [
    ['INV-1', 10],
    ['INV-2', 20]
  ]
};

describe('CSV cells', () => {
  it('never lets a spreadsheet run what someone typed', () => {
    for (const text of ['=HYPERLINK("http://x")', '+cmd|calc', '-2+A1', '@SUM(A1)', '	=1+A1'])
      expect(csvText(text)).toBe(`'${text}`);
  });

  it('leaves figures, phone numbers and ordinary text alone', () => {
    for (const text of ['-250.5', '+971 50 123 4567', '-', 'Villa = 2 floors', 'فيلا', ''])
      expect(csvText(text)).toBe(text);
    expect(csvText(-3)).toBe('-3');
    expect(csvText(null)).toBe('');
  });
});

describe('export logging (SEC-05)', () => {
  const seen: ExportEvent[] = [];
  beforeEach(() => {
    seen.length = 0;
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    onExport((e) => seen.push(e));
  });
  afterEach(() => {
    onExport(null);
    vi.restoreAllMocks();
  });

  it('reports every file export with its name, format and row count', () => {
    exportCsv(table);
    exportXlsx(table);
    expect(seen).toEqual([
      { name: 'invoices', format: 'csv', rows: 2 },
      { name: 'invoices', format: 'xlsx', rows: 2 }
    ]);
  });

  it('never blocks the file when logging fails', () => {
    onExport(() => {
      throw new Error('offline');
    });
    expect(() => exportCsv(table)).not.toThrow();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('lets every role log its own exports, and the mock API keeps them for the audit log', async () => {
    // Staff roles: the external auditor writes nothing; his reads are all logged as data access (ROL-02).
    roles
      .filter((r) => !EXTERNAL_ROLES.includes(r.id))
      .forEach((r) => expect(mayCall(r.id, 'insights', 'logExport', false)).toBe(true));
    const { insightsMock } = await import('../mocks/backofficeMock');
    const handlers = insightsMock as unknown as Record<string, (input: unknown, ctx: { actorId: string }) => unknown>;
    handlers.logExport({ name: 'invoices', format: 'csv', rows: 2 }, { actorId: 'emp-13' });
    expect(exportLog[0]).toMatchObject({ actorId: 'emp-13', name: 'invoices', format: 'csv', rows: 2 });
    // Loading the whole mock API takes a while when every test file runs at once.
  }, 30_000);
});
