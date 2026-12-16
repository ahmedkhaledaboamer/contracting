import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Field, Select } from '../../../components/ui/Input';
import { useEmployeeList, useFeature } from '../../../hooks/useLookups';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { isApiError } from '../../../lib/api/errors';
import { parseCsv, readSpreadsheetRows, toCsv } from '../../../lib/readSpreadsheet';
import type { AttendanceRecord } from '../../../types/backoffice';
import { hrRepository } from '../repository';
import { useStatusFor } from '../timeUi';
import {
  confirmAttendanceImport,
  previewAttendanceImport,
  type AttendanceColumnMapping,
  type AttendanceImportPreview,
  type AttendanceImportSource
} from '../attendanceImport';

const csvSample =
  'employee,date,check_in,check_out,status\nemp-4,2026-11-16,09:20,17:10,late\nemp-5,2026-11-16,,,absent';
const biometricSample =
  'person_id,log_date,first_scan,last_scan,state\nemp-4,2026-11-16,08:55,17:12,present\nemp-5,2026-11-16,09:32,17:05,late';

const csvMapping: AttendanceColumnMapping = {
  employee: 'employee',
  date: 'date',
  checkIn: 'check_in',
  checkOut: 'check_out',
  status: 'status'
};
const biometricMapping: AttendanceColumnMapping = {
  employee: 'person_id',
  date: 'log_date',
  checkIn: 'first_scan',
  checkOut: 'last_scan',
  status: 'state'
};

/** Column names that usually hold each field, for a first guess when a file is loaded. */
const columnHints: Record<keyof AttendanceColumnMapping, RegExp> = {
  employee: /employee|person|staff|email|^id$/i,
  date: /date|day/i,
  checkIn: /in\b|_in|first/i,
  checkOut: /out\b|_out|last/i,
  status: /status|state/i
};

function guessMapping(headers: string[], current: AttendanceColumnMapping): AttendanceColumnMapping {
  const next = { ...current };
  (Object.keys(columnHints) as (keyof AttendanceColumnMapping)[]).forEach((field) => {
    if (!headers.includes(next[field]))
      next[field] = headers.find((header) => columnHints[field].test(header)) ?? next[field];
  });
  return next;
}

const SPREADSHEET_ACCEPT =
  '.csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';

export function AttendanceImportDialog({
  open,
  onClose,
  existing
}: {
  open: boolean;
  onClose: () => void;
  /** Attendance already on file, so a day imported again shows as a duplicate. */
  existing: AttendanceRecord[];
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employees = useEmployeeList();
  const save = useCommand(hrRepository.importAttendance);
  const statusFor = useStatusFor();
  const [source, setSource] = useState<AttendanceImportSource>('csv');
  // HR-04: a device export only while Settings › Features has attendance devices on; Excel and CSV always.
  const devicesOn = useFeature('biometric');
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState(csvSample);
  const [preview, setPreview] = useState<AttendanceImportPreview | null>(null);
  // The backend imports all or nothing: a refused row answers 422 with fieldErrors["records.<index>"].
  const rowRefusal = (error: unknown): string | undefined => {
    if (!isApiError(error) || !preview) return undefined;
    const [field, reason] = Object.entries(error.fieldErrors ?? {}).find(([name]) => name.startsWith('records.')) ?? [];
    if (!field || !reason) return undefined;
    const record = confirmAttendanceImport(preview)[Number(field.split('.')[1])];
    const name = employees.find((e) => e.id === record?.employeeId)?.name;
    return t('hr.att.import.rowRefused', {
      date: record?.date ?? '',
      employee: name ? f.l(name) : (record?.employeeId ?? ''),
      reason: t(reason)
    });
  };
  const [mapping, setMapping] = useState<AttendanceColumnMapping>(csvMapping);
  const headers = parseCsv(csv)[0] ?? [];
  const fields = ['employee', 'date', 'checkIn', 'checkOut', 'status'] as const;

  const load = (file: File) => {
    const workbook = /\.xlsx?$/i.test(file.name);
    void file
      .arrayBuffer()
      .then((data) => readSpreadsheetRows(file.name, data))
      .then((rows) => {
        // A biometric device export keeps its source; any other workbook is an Excel import.
        if (source !== 'biometric') setSource(workbook ? 'excel' : 'csv');
        setFileName(file.name);
        setCsv(toCsv(rows));
        setMapping((current) => guessMapping(rows[0] ?? [], current));
        setPreview(null);
      })
      .catch((error: unknown) =>
        toast.error(t(error instanceof Error && error.message ? error.message : 'spreadsheet.unreadable'))
      );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={t('hr.att.import.title')}
      description={t('hr.att.import.subtitle')}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(devicesOn ? (['csv', 'excel', 'biometric'] as const) : (['csv', 'excel'] as const)).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={source === value ? 'primary' : 'secondary'}
              onClick={() => {
                setSource(value);
                setFileName('');
                setCsv(value === 'biometric' ? biometricSample : csvSample);
                setMapping(value === 'biometric' ? biometricMapping : csvMapping);
                setPreview(null);
              }}
            >
              {t(`hr.att.import.${value}`)}
            </Button>
          ))}
          <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-line px-3 text-[13px] font-medium">
            <span>{t('hr.att.import.upload')}</span>
            <input
              type="file"
              accept={SPREADSHEET_ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) load(file);
              }}
            />
          </label>
        </div>
        <p className="text-xs text-fg-subtle">
          {t('hr.att.import.formats')}
          {fileName ? ` · ${t('hr.att.import.loaded', { name: fileName })}` : ''}
          {` · ${t('hr.att.source')}: ${t(`hr.att.sources.${source}`)}`}
        </p>
        <Field label={t('hr.att.import.filePreview')}>
          <textarea
            value={csv}
            onChange={(event) => {
              setCsv(event.target.value);
              setPreview(null);
            }}
            rows={6}
            className="w-full rounded-lg border border-line bg-surface p-3 font-mono text-xs outline-none focus:border-accent"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {fields.map((field) => (
            <Field key={field} label={t(`hr.att.import.fields.${field}`)}>
              <Select
                value={mapping[field]}
                onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value }))}
              >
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
          onClick={() => setPreview(previewAttendanceImport(csv, mapping, employees, source, existing, statusFor))}
        >
          {t('hr.att.import.preview')}
        </Button>
        {preview && (
          <div className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">{t('hr.att.import.valid', { value: preview.valid })}</Badge>
              <Badge tone="danger">{t('hr.att.import.rejected', { value: preview.rejected })}</Badge>
              <Badge tone="warning">{t('hr.att.import.duplicates', { value: preview.duplicates })}</Badge>
            </div>
            <div className="max-h-52 overflow-auto rounded-lg border border-line">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="p-2 text-start">{t('migration.row')}</th>
                    <th className="p-2 text-start">{t('hr.att.import.fields.employee')}</th>
                    <th className="p-2 text-start">{t('hr.att.import.fields.date')}</th>
                    <th className="p-2 text-start">{t('migration.action')}</th>
                    <th className="p-2 text-start">{t('migration.issues')}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.row} className="border-t border-line">
                      <td className="p-2">{row.row}</td>
                      <td className="p-2">{row.raw[mapping.employee] || '—'}</td>
                      <td className="p-2">{row.record?.date.slice(0, 10) ?? (row.raw[mapping.date] || '—')}</td>
                      <td className="p-2">
                        {row.record
                          ? t('hr.att.import.ready')
                          : row.duplicate
                            ? t('hr.att.import.duplicate')
                            : t('migration.actions.rejected')}
                      </td>
                      <td className={row.duplicate ? 'p-2 text-warning' : 'p-2 text-danger'}>
                        {row.errors.map((error) => t(error)).join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              variant="primary"
              loading={save.isPending}
              disabled={preview.valid === 0}
              onClick={() =>
                save.mutate(
                  {
                    records: confirmAttendanceImport(preview).map(
                      ({ date, employeeId, status, checkIn, checkOut, source, deductionStatus }) => ({
                        date,
                        employeeId,
                        status,
                        checkIn,
                        checkOut,
                        source,
                        deductionStatus
                      })
                    )
                  },
                  {
                    onSuccess: () => {
                      toast.success(t('hr.att.import.imported'));
                      onClose();
                    },
                    onError: (error) => toast.error(rowRefusal(error) ?? errorText(t, error))
                  }
                )
              }
            >
              {t('hr.att.import.confirm')}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
