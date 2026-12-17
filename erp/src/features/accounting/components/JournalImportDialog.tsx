import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DownloadIcon, FileUpIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Select } from '../../../components/ui/Input';
import { useProjectList } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { currentTime } from '../../../lib/dates';
import { exportXlsx } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { readSpreadsheetRows } from '../../../lib/readSpreadsheet';
import { businessDay } from '../../../utils/periods';
import { useAccounts, useEntries } from '../api';
import {
  guessAccount,
  importCandidates,
  journalSheetTemplate,
  parseJournalSheet,
  sheetYear,
  type JournalSheet
} from '../journalImport';
import { accountingRepository } from '../repository';

const MEMORY = 'hh.journalImport.accounts';

/** The account chosen for each name of the sheet last time, on this computer. */
function remembered(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MEMORY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** Imports the accountant's Excel sheet: choose the accounts once, check the preview, save the entries as drafts. */
export function JournalImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const accounts = useAccounts();
  const entries = useEntries();
  const projects = useProjectList();
  const save = useCommand(accountingRepository.importEntries);
  const [today] = useState(() => businessDay(currentTime()));
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<string[][]>([]);
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [memory] = useState(remembered);

  const postable = useMemo(() => (accounts.data ?? []).filter((a) => !a.isHeader && a.active), [accounts.data]);
  const sheet = useMemo<JournalSheet | null>(() => (rows.length ? parseJournalSheet(rows, year) : null), [rows, year]);
  const accountOf = useMemo(
    () =>
      Object.fromEntries(
        (sheet?.accounts ?? []).map((name) => [name, chosen[name] ?? guessAccount(name, postable, memory)])
      ),
    [sheet, chosen, postable, memory]
  );
  const preview = useMemo(
    () =>
      sheet
        ? importCandidates(sheet, {
            accountOf,
            vatAccountId: postable.find((a) => a.systemKey === 'vatInput')?.id ?? '',
            projects,
            existing: entries.data ?? [],
            today
          })
        : [],
    [sheet, accountOf, postable, projects, entries.data, today]
  );
  const ready = preview.flatMap((p) => (p.input ? [p.input] : []));
  const loaded = accounts.isSuccess && entries.isSuccess;

  const load = async (file: File) => {
    try {
      const read = await readSpreadsheetRows(file.name, await file.arrayBuffer());
      setYear(sheetYear(read, today));
      setChosen({});
      setRows(read);
      setFileName(file.name);
    } catch (error) {
      toast.error(t(error instanceof Error && error.message ? error.message : 'spreadsheet.unreadable'));
    }
  };

  const remember = () => {
    try {
      const names = Object.entries(accountOf).filter(([, id]) => id);
      localStorage.setItem(
        MEMORY,
        JSON.stringify({ ...memory, ...Object.fromEntries(names.map(([name, id]) => [name.toLowerCase(), id])) })
      );
    } catch {
      // Only a convenience for the next file.
    }
  };

  const submit = () =>
    save.mutate(
      { entries: ready },
      {
        onSuccess: (saved) => {
          remember();
          toast.success(t('acct.imp.done', { n: f.number(saved.length) }));
          onClose();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t('acct.imp.title')}
      description={t('acct.imp.subtitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            disabledReason={ready.length ? undefined : t('acct.imp.nothing')}
            onClick={submit}
          >
            {t('acct.imp.confirm', { n: f.number(ready.length) })}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-surface-2">
            <FileUpIcon className="size-4" />
            {t('migration.upload')}
            <input
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={!loaded}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void load(file);
              }}
            />
          </label>
          <Button
            variant="ghost"
            icon={<DownloadIcon />}
            onClick={() =>
              exportXlsx({
                name: 'journal-template',
                title: 'journal',
                rtl: false,
                headers: journalSheetTemplate[0],
                rows: journalSheetTemplate.slice(1)
              })
            }
          >
            {t('migration.templateXlsx')}
          </Button>
          {fileName && <span className="text-xs text-fg-subtle">{fileName}</span>}
        </div>

        {sheet && (
          <>
            <div className="space-y-3 rounded-lg border border-line p-3">
              <p className="text-sm font-medium">{t('acct.imp.accounts')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {sheet.needsYear && (
                  <Field label={t('acct.imp.year')} htmlFor="import-year" hint={t('acct.imp.yearHint')}>
                    <Select id="import-year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
                      {[0, 1, 2].map((back) => (
                        <option key={back} value={Number(today.slice(0, 4)) - back}>
                          {Number(today.slice(0, 4)) - back}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {sheet.accounts.map((name, i) => (
                  <Field key={name} label={name} htmlFor={`import-account-${i}`} required>
                    <Select
                      id={`import-account-${i}`}
                      value={accountOf[name]}
                      onChange={(e) => setChosen((c) => ({ ...c, [name]: e.target.value }))}
                    >
                      <option value="">{t('acct.imp.choose')}</option>
                      {postable.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {f.l(a.name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Badge tone="success">{t('acct.imp.ready', { n: f.number(ready.length) })}</Badge>
              <Badge tone="danger">{t('acct.imp.stopped', { n: f.number(preview.length - ready.length) })}</Badge>
            </div>
            <div className="max-h-80 overflow-auto rounded-lg border border-line">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="p-2 text-start">{t('acct.je.date')}</th>
                    <th className="p-2 text-start">{t('acct.je.reference')}</th>
                    <th className="p-2 text-start">{t('acct.je.memo')}</th>
                    <th className="p-2 text-end">{t('acct.je.amount')}</th>
                    <th className="p-2 text-start">{t('migration.issues')}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((p) => (
                    <tr key={p.row} className="border-t border-line align-top">
                      <td className="whitespace-nowrap p-2">{p.date ? f.date(p.date) : '—'}</td>
                      <td className="p-2">{[...p.invoices, ...p.entryNos.map((n) => `#${n}`)].join(', ') || '—'}</td>
                      <td className="p-2">
                        {[...new Set(p.lines.map((l) => l.description).filter(Boolean))].join('; ') || '—'}
                      </td>
                      <td className="whitespace-nowrap p-2 text-end tabular-nums">{f.money(p.total)}</td>
                      <td className="p-2">
                        {p.errors.map((e) => (
                          <p key={e} className="text-danger">
                            {t(e)}
                          </p>
                        ))}
                        {p.warnings.map((w) => (
                          <p key={w} className="text-warning">
                            {t(w)}
                          </p>
                        ))}
                        {!p.errors.length && !p.warnings.length && (
                          <span className="text-success">{t('acct.imp.ok')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
