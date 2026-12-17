import { importTemplates, type ImportDryRun } from './contracts';

/** The reject report: one line per rejected row, with its values and reasons, as CSV rows (header first). */
export function rejectReportRows(dryRun: ImportDryRun, reason: (key: string) => string): string[][] {
  const fields = importTemplates[dryRun.entity];
  return [
    ['row', ...fields, 'errors'],
    ...dryRun.rows
      .filter((row) => row.action === 'rejected')
      .map((row) => [
        String(row.row),
        ...fields.map((field) => row.values[field] ?? ''),
        row.errors.map(reason).join('; ')
      ]),
    ...(dryRun.fileErrors ?? []).map((error) => ['file', ...fields.map(() => ''), reason(error)])
  ];
}
