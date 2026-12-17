import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { UploadIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { MenuItem, Popover } from '../../../components/ui/Popover';
import { usePermission } from '../../../hooks/usePermission';
import { readSpreadsheetRows, toCsv } from '../../../lib/readSpreadsheet';
import { canImportEntity, type ImportEntity } from '../contracts';
import type { ImportFile } from './DataImportPanel';

// Every table renders this button, so the import panel (engine, previews, history kinds) loads only when a file is chosen.
const DataImportPanel = lazy(() => import('./DataImportPanel').then((m) => ({ default: m.DataImportPanel })));

const ACCEPT = '.csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * "Import" beside a table's Columns and Export (DataTable's `importEntity`), for whoever may add its records: it opens
 * the file picker at once, then the preview of that file (create / update / rejected, the reject report) to apply.
 * A table that takes more than one kind of file first asks which.
 */
export function TableImportButton({ entities }: { entities: ImportEntity[] }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<ImportEntity | null>(null);
  const [file, setFile] = useState<ImportFile | null>(null);
  const allowed = entities.filter((entity) => canImportEntity(role, entity));
  if (allowed.length === 0) return null;

  const pick = (entity: ImportEntity) => {
    setTarget(entity);
    input.current?.click();
  };
  const label = <span className="hidden sm:inline">{t('table.import')}</span>;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="table-import-file"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (!chosen) return;
          void chosen
            .arrayBuffer()
            .then((data) => readSpreadsheetRows(chosen.name, data))
            .then((rows) => setFile({ name: chosen.name, csv: toCsv(rows) }))
            .catch((error: unknown) =>
              toast.error(t(error instanceof Error && error.message ? error.message : 'spreadsheet.unreadable'))
            );
        }}
      />
      {allowed.length === 1 ? (
        <Button size="sm" variant="secondary" icon={<UploadIcon />} onClick={() => pick(allowed[0])}>
          {label}
        </Button>
      ) : (
        <Popover
          className="w-64"
          trigger={({ toggle, open }) => (
            <Button size="sm" variant="secondary" icon={<UploadIcon />} onClick={toggle} aria-expanded={open}>
              {label}
            </Button>
          )}
        >
          {(close) =>
            allowed.map((entity) => (
              <MenuItem
                key={entity}
                onClick={() => {
                  close();
                  pick(entity);
                }}
              >
                {t(`migration.entities.${entity}`)}
              </MenuItem>
            ))
          }
        </Popover>
      )}
      {file && target && (
        <Dialog
          open
          size="xl"
          onClose={() => setFile(null)}
          title={`${t('table.import')} · ${t(`migration.entities.${target}`)}`}
        >
          <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-surface-2" aria-busy="true" />}>
            <DataImportPanel
              key={`${file.name}-${file.csv.length}`}
              only={target}
              file={file}
              onApplied={() => setFile(null)}
            />
          </Suspense>
        </Dialog>
      )}
    </>
  );
}
