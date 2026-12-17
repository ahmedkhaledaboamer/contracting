import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DownloadIcon, FileUpIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Field, Select } from '../../../components/ui/Input';
import { usePermission } from '../../../hooks/usePermission';
import { exportCsv, exportXlsx } from '../../../lib/exportTable';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { parseCsv, readSpreadsheetRows, toCsv } from '../../../lib/readSpreadsheet';
import { insightsRepository } from '../../insights/repository';
import {
  canImportEntity,
  importEntities,
  importExamples,
  importTemplates,
  requiredImportFields,
  type ImportDryRun,
  type ImportEntity,
  type ImportMapping
} from '../contracts';
import { rejectReportRows } from '../rejectReport';
import { migrationRepository, openingBalanceKeys } from '../repository';

const sampleCsv = (entity: ImportEntity) => toCsv([importTemplates[entity], ...importExamples[entity]]);
const squash = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '');

/** Each template field reads the column with the same name (ignoring case, spaces and dashes) when there is one. */
function guessMapping(entity: ImportEntity, headers: string[]): ImportMapping {
  return Object.fromEntries(
    importTemplates[entity].map((field) => [field, headers.find((h) => squash(h) === squash(field)) ?? ''])
  );
}

/** A file chosen from a table's Import button, read as CSV. */
export interface ImportFile {
  name: string;
  csv: string;
}

/**
 * Settings › Data import, or one table's own import (`only`) in a dialog. Given the `file` chosen from the table's
 * Import button, it previews that file at once; the column mapping stays folded away unless it needs changing.
 */
export function DataImportPanel({
  only,
  file,
  onApplied
}: {
  only?: ImportEntity;
  file?: ImportFile;
  onApplied?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const [entity, setEntity] = useState<ImportEntity>(only ?? 'customers');
  const [csv, setCsv] = useState(file?.csv ?? (only ? '' : sampleCsv('customers')));
  const [fileName, setFileName] = useState(file?.name ?? '');
  const headers = useMemo(() => parseCsv(csv.trim())[0] ?? [], [csv]);
  const [mapping, setMapping] = useState<ImportMapping>(() =>
    guessMapping(entity, file ? (parseCsv(file.csv.trim())[0] ?? []) : importTemplates[entity])
  );
  const [preview, setPreview] = useState<ImportDryRun | null>(null);
  const dryRun = useCommand(insightsRepository.dryRunImport);
  const apply = useCommand(insightsRepository.applyImport);
  const openingBatches = useQuery({
    queryKey: openingBalanceKeys.all,
    queryFn: ({ signal }) => migrationRepository.listOpeningBalances(undefined, signal),
    enabled: entity === 'openingBalances' && canImportEntity(role, 'openingBalances')
  });
  // What is on file already (to match by code, email or phone) is read by the API, not sent from here.
  const runPreview = (text: string, map: ImportMapping) =>
    dryRun.mutate(
      { entity, csv: text, mapping: map, existing: [] },
      { onSuccess: setPreview, onError: (error) => toast.error(errorText(t, error)) }
    );
  const started = useRef(false);
  useEffect(() => {
    if (!file || started.current || !canImportEntity(role, entity)) return;
    started.current = true;
    runPreview(csv, mapping);
  });

  if (!canImportEntity(role, entity)) return <p className="p-5 text-sm text-danger">{t('migration.forbidden')}</p>;
  const fields = importTemplates[entity];
  const keyField = fields[0];
  const loadText = (text: string, name: string) => {
    const map = guessMapping(entity, parseCsv(text.trim())[0] ?? []);
    setCsv(text);
    setFileName(name);
    setMapping(map);
    setPreview(null);
    if (file) runPreview(text, map);
  };
  const template = (format: 'csv' | 'xlsx') =>
    (format === 'csv' ? exportCsv : exportXlsx)({
      name: `${entity}-template`,
      title: entity,
      rtl: false,
      headers: fields,
      rows: importExamples[entity]
    });

  const editor = (
    <>
      <Field label={t('migration.csv')} htmlFor="import-csv">
        <textarea
          id="import-csv"
          value={csv}
          onChange={(event) => {
            setCsv(event.target.value);
            setPreview(null);
          }}
          rows={6}
          className="w-full rounded-lg border border-line bg-surface p-3 font-mono text-xs outline-none focus:border-accent"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map((field) => (
          <Field
            key={field}
            label={t(`migration.fields.${field}`)}
            htmlFor={`map-${field}`}
            required={requiredImportFields[entity].includes(field)}
          >
            <Select
              id={`map-${field}`}
              value={mapping[field] ?? ''}
              onChange={(event) => {
                setMapping((current) => ({ ...current, [field]: event.target.value }));
                setPreview(null);
              }}
            >
              <option value="">{t('migration.notMapped')}</option>
              {headers.map((header) => (
                <option key={header} value={header}>
                  {header}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      <Button
        variant="primary"
        loading={dryRun.isPending}
        disabled={!csv.trim()}
        onClick={() => runPreview(csv, mapping)}
      >
        {t('migration.preview')}
      </Button>
    </>
  );

  return (
    <div className="space-y-5">
      {!only && (
        <div className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
          {t('migration.mockNotice')}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('migration.entity')} htmlFor="import-entity" hint={t(`migration.hints.${entity}`)}>
          <Select
            id="import-entity"
            value={entity}
            disabled={Boolean(only)}
            onChange={(event) => {
              const value = event.target.value as ImportEntity;
              setEntity(value);
              setCsv(sampleCsv(value));
              setFileName('');
              setMapping(guessMapping(value, importTemplates[value]));
              setPreview(null);
            }}
          >
            {importEntities.map((value) => (
              <option key={value} value={value}>
                {t(`migration.entities.${value}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-wrap items-end gap-2">
          <Button icon={<DownloadIcon />} onClick={() => template('csv')}>
            {t('migration.template')}
          </Button>
          <Button icon={<DownloadIcon />} onClick={() => template('xlsx')}>
            {t('migration.templateXlsx')}
          </Button>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-surface-2">
            <FileUpIcon className="size-4" />
            {t(file ? 'migration.anotherFile' : 'migration.upload')}
            <input
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                void file
                  .arrayBuffer()
                  .then((data) => readSpreadsheetRows(file.name, data))
                  .then((rows) => loadText(toCsv(rows), file.name))
                  .catch((error: unknown) =>
                    toast.error(t(error instanceof Error && error.message ? error.message : 'spreadsheet.unreadable'))
                  );
              }}
            />
          </label>
          {fileName && <span className="text-xs text-fg-subtle">{fileName}</span>}
        </div>
      </div>
      {file ? (
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">{t('migration.adjustColumns')}</summary>
          <div className="mt-4 space-y-5">{editor}</div>
        </details>
      ) : (
        editor
      )}
      {file && dryRun.isPending && <p className="text-sm text-fg-muted">{t('migration.previewing')}</p>}
      {preview && (
        <div className="space-y-4 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone="success">{t('migration.toCreate', { value: preview.toCreate })}</Badge>
            <Badge tone="info">{t('migration.toUpdate', { value: preview.toUpdate })}</Badge>
            <Badge tone="danger">{t('migration.rejected', { value: preview.rejected })}</Badge>
            {preview.totals && (
              <Badge tone={preview.totals.debit === preview.totals.credit ? 'success' : 'danger'}>
                {t('migration.totals', {
                  debit: f.money(preview.totals.debit),
                  credit: f.money(preview.totals.credit)
                })}
              </Badge>
            )}
          </div>
          {(preview.fileErrors ?? []).length > 0 && (
            <ul role="alert" className="space-y-1 rounded-lg bg-danger/10 p-3 text-sm text-danger">
              {preview.fileErrors?.map((error) => (
                <li key={error}>{t(error)}</li>
              ))}
            </ul>
          )}
          <div className="max-h-64 overflow-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-surface-2">
                  <th className="p-2 text-start">{t('migration.row')}</th>
                  <th className="p-2 text-start">{t(`migration.fields.${keyField}`)}</th>
                  <th className="p-2 text-start">{t('migration.action')}</th>
                  <th className="p-2 text-start">{t('migration.issues')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.row} className="border-t border-line">
                    <td className="p-2">{row.row}</td>
                    <td className="p-2 font-mono">{row.values[keyField] || '—'}</td>
                    <td className="p-2">{t(`migration.actions.${row.action}`)}</td>
                    <td className="p-2 text-danger">
                      {[
                        ...row.errors.map((error) => t(error)),
                        ...(row.values.ledger !== undefined && row.errors.length
                          ? [t('migration.ledgerIs', { amount: f.money(Number(row.values.ledger)) })]
                          : [])
                      ].join(' · ') ||
                        (row.duplicateBy
                          ? t('migration.duplicate', { field: t(`migration.fields.${row.duplicateBy}`) })
                          : '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            {(preview.rejected > 0 || (preview.fileErrors ?? []).length > 0) && (
              <Button
                icon={<DownloadIcon />}
                onClick={() => {
                  const [head, ...rows] = rejectReportRows(preview, (key) => t(key));
                  exportCsv({ name: `${entity}-rejects`, title: entity, rtl: false, headers: head, rows });
                }}
              >
                {t('migration.errorReport')}
              </Button>
            )}
            {entity === 'trialBalance' ? (
              preview.rejected === 0 &&
              !preview.fileErrors?.length && <Badge tone="success">{t('migration.reconciled')}</Badge>
            ) : (
              <Button
                variant="primary"
                loading={apply.isPending}
                disabled={preview.toCreate + preview.toUpdate === 0 || (preview.fileErrors ?? []).length > 0}
                onClick={() =>
                  apply.mutate(
                    { dryRun: preview },
                    {
                      onSuccess: () => {
                        toast.success(t(entity === 'openingBalances' ? 'migration.submitted' : 'migration.applied'));
                        setPreview(null);
                        onApplied?.();
                        if (entity === 'openingBalances') void openingBatches.refetch();
                      },
                      onError: (error) => toast.error(errorText(t, error))
                    }
                  )
                }
              >
                {t(entity === 'openingBalances' ? 'migration.submitOpening' : 'migration.confirm')}
              </Button>
            )}
          </div>
        </div>
      )}
      {entity === 'openingBalances' && (openingBatches.data ?? []).length > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">{t('migration.opening.history')}</h3>
          <ul className="space-y-1 text-sm">
            {openingBatches.data?.map((batch) => (
              <li key={batch.id} className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={batch.status === 'posted' ? 'success' : batch.status === 'rejected' ? 'danger' : 'warning'}
                >
                  {t(`migration.opening.status.${batch.status}`)}
                </Badge>
                <span>
                  {t('migration.opening.summary', { date: f.date(batch.asOf), amount: f.money(batch.debit) })}
                </span>
                {batch.entryCode && <span className="font-mono text-xs">{batch.entryCode}</span>}
                {batch.reason && <span className="text-fg-muted">{batch.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
