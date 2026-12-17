import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DownloadIcon, LandmarkIcon, Trash2Icon, UploadIcon, WandSparklesIcon } from 'lucide-react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import type { ColumnDef } from '../../../lib/table';
import type { BookItem, StatementLine } from '../../../types/accounting';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { accountingRepository, type StatementView } from '../repository';
import { useAccounts, useBankAccounts, useBookItems, useCanPost, useEntries, useStatements } from '../api';
import { BankAccountsCard } from '../components/BankAccountsCard';
import { BooksGuard } from '../components/BooksShared';
import { useBankAccountField } from '../components/useBankAccountField';
import { useAed, useAedColumn } from '../components/booksFormat';
import { guessMapping, mapStatementRows, parseCsv, type ColumnMapping, type CsvTable } from '../csv';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { RecordDetails } from '../../../components/ui/RecordDetails';

const lineId = (l: StatementLine) => l.id;

export function BankReconciliationPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const canPost = useCanPost();
  const { data, isLoading, isError, refetch } = useStatements();
  const books = useBookItems();
  // `?statement=<id or code>` shows that statement; `?open=<line id>` opens one of its lines.
  const [pickedParam, setPickedParam] = useRecordParam('statement');
  const picked = pickedParam ?? '';
  const setPicked = (id: string) => setPickedParam(id || null);
  const [importing, setImporting] = useState(false);
  const statement = (data ?? []).find((s) => s.id === picked || s.code === picked) ?? data?.[0];
  const accounts = useBankAccountField();
  // The book lines of the account on screen: each bank account is reconciled on its own.
  const accountId = statement?.accountId ?? accounts.mainId;
  const bookLines = (books.data ?? []).filter((b) => b.accountId === accountId);

  /** A sample statement built from unmatched bank lines plus a bank charge, so the flow can be tried end to end. */
  const downloadSample = () => {
    const items = bookLines.slice(0, 8);
    const rows = [
      ['Date', 'Description', 'Reference', 'Amount'],
      ...items.map((b) => [b.date, b.memo.replace(/"/g, "'"), b.reference, b.amount.toFixed(2)]),
      [new Date().toISOString().slice(0, 10), 'Monthly account maintenance fee', 'FEE-ENBD', '-52.50']
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'enbd-statement-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.bank.title')}
        description={t('acct.bank.subtitle')}
        actions={
          <>
            <Button size="sm" variant="secondary" icon={<DownloadIcon />} onClick={downloadSample}>
              {t('acct.bank.sample')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<UploadIcon />}
              disabledReason={canPost ? undefined : t('acct.readOnly')}
              onClick={() => setImporting(true)}
            >
              {t('acct.bank.import')}
            </Button>
          </>
        }
      />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        <BankAccountsCard />
        {!statement ? (
          <Card>
            <EmptyState icon={LandmarkIcon} title={t('acct.bank.none')} description={t('acct.bank.noneBody')} />
          </Card>
        ) : (
          <>
            <Card className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Select
                aria-label={t('acct.bank.statements')}
                value={statement.id}
                onChange={(e) => setPicked(e.target.value)}
                className="h-8 text-[13px]"
              >
                {(data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {accounts.several ? `${accounts.nameOf(s.accountId)} · ` : ''}
                    {s.fileName} · {f.date(s.importedAt)}
                  </option>
                ))}
              </Select>
              <Badge tone={statement.status === 'finalized' ? 'success' : 'warning'} dot>
                {t(`acct.status.${statement.status === 'finalized' ? 'finalized' : 'open'}`)}
              </Badge>
            </Card>
            <StatementPanel statement={statement} />
          </>
        )}
      </BooksGuard>
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(id) => {
            setImporting(false);
            setPicked(id);
          }}
        />
      )}
      <p className="text-xs text-fg-subtle">
        {t('acct.bank.bookItems')}
        {accounts.several ? ` (${accounts.nameOf(accountId)})` : ''}: {books.data ? f.number(bookLines.length) : '…'} ·{' '}
        {aed(bookLines.reduce((s, b) => s + b.amount, 0))}
      </p>
    </div>
  );
}

function StatementPanel({ statement }: { statement: StatementView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const k = useColumnKit<StatementLine>();
  const amount = useAedColumn();
  const canPost = useCanPost();
  const entries = useEntries();
  const autoMatch = useCommand(accountingRepository.autoMatch);
  const unmatch = useCommand(accountingRepository.unmatchLine);
  const postItem = useCommand(accountingRepository.postBankItem);
  const finalize = useCommand(accountingRepository.finalizeStatement);
  const [matching, setMatching] = useState<StatementLine | null>(null);
  const [splitting, setSplitting] = useState<StatementLine | null>(null);
  const remove = useCommand(accountingRepository.deleteStatement);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const open = statement.status === 'open';
  const editable = open && canPost;
  const codeOf = (id: string) => entries.data?.find((e) => e.id === id)?.code ?? '';
  const codesOf = (m: NonNullable<StatementLine['match']>) =>
    [m, ...(m.also ?? [])].map((x) => codeOf(x.entryId)).join(', ');
  const fail = (error: unknown) => toast.error(errorText(t, error));
  const zero = Math.abs(statement.difference) < 0.005 && statement.unmatched === 0;
  const details = useOpenRecord(statement.lines, lineId);
  const line = details.record;
  const lineActions = (r: StatementLine) =>
    editable ? (
      <div className="flex justify-end gap-1">
        {r.match ? (
          <Button
            size="xs"
            variant="ghost"
            loading={unmatch.pendingInputs.some((i) => i.lineId === r.id)}
            onClick={() => unmatch.mutate({ id: statement.id, lineId: r.id }, { onError: fail })}
          >
            {t('acct.bank.unmatch')}
          </Button>
        ) : (
          <>
            <Button size="xs" variant="ghost" onClick={() => setMatching(r)}>
              {t('acct.bank.match')}
            </Button>
            {(r.amount < 0 ? (['charge'] as const) : (['interest', 'unknown'] as const)).map((kind) => (
              <Button
                key={kind}
                size="xs"
                variant="ghost"
                loading={postItem.pendingInputs.some(
                  (i) => i.lineId === r.id && Boolean(i.interest) === (kind === 'interest')
                )}
                onClick={() =>
                  postItem.mutate(
                    { id: statement.id, lineId: r.id, interest: kind === 'interest' },
                    { onSuccess: (e) => toast.success(t('acct.bank.postedItem', { code: e.code })), onError: fail }
                  )
                }
              >
                {t(`acct.bank.postAs.${kind}`)}
              </Button>
            ))}
            <Button size="xs" variant="ghost" onClick={() => setSplitting(r)}>
              {t('acct.bank.split2')}
            </Button>
          </>
        )}
      </div>
    ) : null;

  const columns = useMemo<ColumnDef<StatementLine>[]>(
    () => [
      k.date('date', t('acct.je.date'), (r) => r.date),
      k.text('description', t('acct.je.memo'), (r) => r.description, true),
      k.text('reference', t('acct.je.reference'), (r) => r.reference),
      amount<StatementLine>('amount', t('acct.je.amount'), (r) => r.amount),
      {
        id: 'match',
        accessorFn: (r) => (r.match ? codeOf(r.match.entryId) : ''),
        header: t('acct.bank.match'),
        meta: { label: t('acct.bank.match') },
        cell: ({ row }) =>
          row.original.match ? (
            <Badge tone="success" dot>
              {t('acct.bank.matched', { code: codesOf(row.original.match) })}
              {row.original.match.auto ? ` · ${t('acct.bank.auto')}` : ''}
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              {t('acct.bank.unmatched')}
            </Badge>
          )
      },
      k.actions(lineActions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, amount, editable, entries.data, unmatch.pendingInputs, postItem.pendingInputs, statement.id]
  );

  return (
    <>
      <StatTiles
        tiles={[
          { label: t('acct.bank.statementTotal'), value: aed(statement.statementTotal) },
          { label: t('acct.bank.matchedTotal'), value: aed(statement.matchedTotal) },
          { label: t('acct.difference'), value: aed(statement.difference) },
          { label: t('acct.bank.unmatched'), value: String(statement.unmatched) }
        ]}
      />
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<WandSparklesIcon />}
            loading={autoMatch.isPending}
            disabledReason={canPost ? undefined : t('acct.readOnly')}
            onClick={() =>
              autoMatch.mutate(
                { id: statement.id },
                { onSuccess: (n) => toast.success(t('acct.bank.autoMatched', { n })), onError: fail }
              )
            }
          >
            {t('acct.bank.autoMatch')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={finalize.isPending}
            disabledReason={!canPost ? t('acct.readOnly') : zero ? undefined : t('acct.bank.needZero')}
            onClick={() =>
              finalize.mutate(
                { id: statement.id },
                { onSuccess: () => toast.success(t('acct.bank.finalized')), onError: fail }
              )
            }
          >
            {t('acct.bank.finalize')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2Icon />}
            disabledReason={
              !canPost
                ? t('acct.readOnly')
                : statement.lines.some((l) => l.match)
                  ? t('finForms.statement.err.matched')
                  : undefined
            }
            onClick={() => setConfirmDelete(true)}
          >
            {t('finForms.statement.delete')}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        tone="danger"
        title={t('finForms.statement.delete')}
        description={t('finForms.statement.confirm', { code: statement.code, file: statement.fileName })}
        confirmLabel={t('finForms.statement.delete')}
        onConfirm={() =>
          remove.mutate(
            { id: statement.id },
            {
              onSuccess: () => {
                toast.success(t('finForms.statement.deleted', { code: statement.code }));
                setConfirmDelete(false);
              },
              onError: fail
            }
          )
        }
      />
      <DataTable<StatementLine>
        data={statement.lines}
        columns={columns}
        getRowId={(r) => r.id}
        exportName={`bank-reconciliation-${statement.code}`}
        exportTitle={`${t('acct.bank.title')} · ${statement.code}`}
        onRowClick={details.open}
        pageSize={50}
      />
      {line && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${statement.code} · ${line.reference || line.description}`}
          subtitle={
            line.match ? (
              <Badge tone="success" dot>
                {t('acct.bank.matched', { code: codesOf(line.match) })}
                {line.match.auto ? ` · ${t('acct.bank.auto')}` : ''}
              </Badge>
            ) : (
              <Badge tone="warning" dot>
                {t('acct.bank.unmatched')}
              </Badge>
            )
          }
          fields={[
            { label: t('acct.je.date'), value: f.date(line.date) },
            { label: t('acct.je.reference'), value: line.reference || '—' },
            { label: t('acct.je.amount'), value: aed(line.amount) },
            { label: t('acct.bank.statements'), value: `${statement.code} · ${statement.fileName}` },
            { label: t('acct.je.memo'), value: line.description, full: true }
          ]}
          links={
            line.match
              ? [
                  {
                    label: codeOf(line.match.entryId) || line.match.entryId,
                    to: `/finance/journal?open=${encodeURIComponent(line.match.entryId)}`
                  }
                ]
              : []
          }
          actions={lineActions(line)}
        />
      )}
      {matching && (
        <MatchDialog
          statementId={statement.id}
          accountId={statement.accountId}
          line={matching}
          others={statement.lines.filter((l) => !l.match && l.id !== matching.id)}
          onClose={() => setMatching(null)}
        />
      )}
      {splitting && <SplitDialog statementId={statement.id} line={splitting} onClose={() => setSplitting(null)} />}
    </>
  );
}

function MatchDialog({
  statementId,
  accountId,
  line,
  others: otherLines,
  onClose
}: {
  statementId: string;
  accountId: string;
  line: StatementLine;
  others: StatementLine[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const books = useBookItems();
  const match = useCommand(accountingRepository.matchLine);
  const items = (books.data ?? []).filter((b) => b.accountId === accountId);
  const same = items.filter((b) => Math.abs(b.amount - line.amount) < 0.005);
  const others = items.filter((b) => !same.includes(b)).slice(0, 40);
  // ACC-04: several book lines for this bank line, or several bank lines for one book line, once the totals agree.
  const [bookIds, setBookIds] = useState<string[]>([]);
  const [lineIds, setLineIds] = useState<string[]>([]);
  const toggle = (set: typeof setBookIds, id: string) =>
    set((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const chosen = items.filter((b) => bookIds.includes(b.lineId));
  const bankTotal = [line, ...otherLines.filter((l) => lineIds.includes(l.id))].reduce((s, l) => s + l.amount, 0);
  const bookTotal = chosen.reduce((s, b) => s + b.amount, 0);
  const agree = chosen.length > 0 && Math.abs(bankTotal - bookTotal) < 0.005;
  const matchChosen = () =>
    match.mutate(
      {
        id: statementId,
        lineId: line.id,
        entryId: chosen[0].entryId,
        bookLineId: chosen[0].lineId,
        alsoBookLines: chosen.slice(1).map((b) => b.lineId),
        alsoLines: lineIds
      },
      { onSuccess: onClose, onError: (error) => toast.error(errorText(t, error)) }
    );
  const pick = (b: BookItem) =>
    match.mutate(
      { id: statementId, lineId: line.id, entryId: b.entryId, bookLineId: b.lineId },
      { onSuccess: onClose, onError: (error) => toast.error(errorText(t, error)) }
    );
  const list = (title: string, rows: BookItem[]) =>
    rows.length > 0 && (
      <div>
        <p className="mb-1 text-xs font-medium text-fg-subtle">{title}</p>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {rows.map((b) => (
            <li key={b.lineId} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
              <input
                type="checkbox"
                aria-label={t('acct.bank.choose', { code: b.entryCode })}
                checked={bookIds.includes(b.lineId)}
                onChange={() => toggle(setBookIds, b.lineId)}
              />
              <span className="min-w-0 flex-1">
                <span className="font-mono text-xs text-fg-muted">{b.entryCode}</span> · {f.date(b.date)} ·{' '}
                {b.reference}
                <span className="block truncate text-xs text-fg-subtle">{b.memo}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{aed(b.amount)}</span>
                <Button
                  size="xs"
                  loading={match.pendingInputs.some((i) => i.bookLineId === b.lineId)}
                  onClick={() => pick(b)}
                >
                  {t('acct.bank.match')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('acct.bank.matchTitle')}
      description={`${f.date(line.date)} · ${line.description} · ${aed(line.amount)}`}
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto">
        {items.length === 0 && <p className="text-sm text-fg-subtle">{t('acct.bank.noCandidates')}</p>}
        {list(t('acct.bank.sameAmount'), same)}
        {list(t('acct.bank.otherItems'), others)}
        {otherLines.length > 0 && items.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-fg-subtle">{t('acct.bank.withLines')}</p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {otherLines.slice(0, 40).map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                  <input
                    type="checkbox"
                    aria-label={t('acct.bank.choose', { code: l.reference || l.description })}
                    checked={lineIds.includes(l.id)}
                    onChange={() => toggle(setLineIds, l.id)}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {f.date(l.date)} · {l.description}
                  </span>
                  <span className="tabular-nums">{aed(l.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {(bookIds.length > 0 || lineIds.length > 0) && (
        <div className="mt-3 flex items-center justify-between gap-3 text-[13px]">
          <span className="tabular-nums">{t('acct.bank.totals', { bank: aed(bankTotal), books: aed(bookTotal) })}</span>
          <Button
            size="sm"
            variant="primary"
            loading={match.isPending}
            disabledReason={agree ? undefined : t('acct.err.matchTotal')}
            onClick={matchChosen}
          >
            {t('acct.bank.matchChosen')}
          </Button>
        </div>
      )}
    </Dialog>
  );
}

/** ACC-04: posts a bank line to accounts of the accountant's choice, for example a loan payment's principal and interest. */
function SplitDialog({
  statementId,
  line,
  onClose
}: {
  statementId: string;
  line: StatementLine;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const aed = useAed();
  const accounts = useAccounts();
  const banks = useBankAccounts();
  const f = useFormat();
  const post = useCommand(accountingRepository.postBankItem);
  const total = Math.abs(line.amount);
  const [rows, setRows] = useState([{ accountId: '', amount: String(total) }]);
  const used = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const ready = rows.every((r) => r.accountId && Number(r.amount) > 0) && Math.abs(used - total) < 0.005;
  const set = (i: number, patch: Partial<(typeof rows)[number]>) =>
    setRows((all) => all.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const bankIds = new Set((banks.data ?? []).map((b) => b.id));
  const options = (accounts.data ?? []).filter((a) => !a.isHeader && a.active && !bankIds.has(a.id));
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('acct.bank.split2')}
      description={`${line.description} · ${aed(line.amount)}`}
    >
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <Select
              aria-label={t('acct.bank.splitAccount')}
              className="flex-1"
              value={r.accountId}
              onChange={(e) => set(i, { accountId: e.target.value })}
            >
              <option value="">{t('acct.bank.splitAccount')}</option>
              {options.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {f.l(a.name)}
                </option>
              ))}
            </Select>
            <Input
              aria-label={t('acct.je.amount')}
              className="w-36"
              inputMode="decimal"
              value={r.amount}
              onChange={(e) => set(i, { amount: e.target.value })}
            />
            {rows.length > 1 && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('common.delete')}
                onClick={() => setRows((all) => all.filter((_, k) => k !== i))}
              >
                <Trash2Icon />
              </Button>
            )}
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 pt-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setRows((all) => [
                ...all,
                { accountId: '', amount: String(Math.max(0, Math.round((total - used) * 100) / 100)) }
              ])
            }
          >
            {t('acct.bank.splitAdd')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={post.isPending}
            disabledReason={ready ? undefined : t('acct.err.splitTotal')}
            onClick={() =>
              post.mutate(
                {
                  id: statementId,
                  lineId: line.id,
                  splits: rows.map((r) => ({ accountId: r.accountId, amount: Number(r.amount) }))
                },
                {
                  onSuccess: (e) => {
                    toast.success(t('acct.bank.postedItem', { code: e.code }));
                    onClose();
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('acct.bank.splitPost')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** CSV import: read the file, map its columns, check every row, then import the valid ones. */
function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const save = useCommand(accountingRepository.importStatement);
  const [fileName, setFileName] = useState('statement.csv');
  const [raw, setRaw] = useState('');
  const [table, setTable] = useState<CsvTable | null>(null);
  const [map, setMap] = useState<ColumnMapping | null>(null);
  const [skipInvalid, setSkipInvalid] = useState(false);
  const accounts = useBankAccountField();
  const [accountId, setAccountId] = useState('');

  const load = (text: string) => {
    setRaw(text);
    const parsed = parseCsv(text);
    setTable(parsed.headers.length ? parsed : null);
    setMap(parsed.headers.length ? guessMapping(parsed.headers) : null);
  };
  const rows = table && map ? mapStatementRows(table, map) : [];
  const valid = rows.filter((r) => r.ok);
  const canImport = valid.length > 0 && (skipInvalid || valid.length === rows.length);
  const split = map ? map.amount === undefined : false;

  const column = (label: string, value: number | undefined, onChange: (v: number) => void) => (
    <Field label={label} htmlFor={`map-${label}`}>
      <Select
        id={`map-${label}`}
        value={value ?? ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 text-[13px]"
      >
        {(table?.headers ?? []).map((h, i) => (
          <option key={`${h}-${i}`} value={i}>
            {h || `#${i + 1}`}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t('acct.bank.import')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={save.isPending}
            disabled={!canImport}
            onClick={() =>
              save.mutate(
                { fileName, lines: valid.map((r) => r.line), ...(accountId ? { accountId } : {}) },
                {
                  onSuccess: (s) => {
                    toast.success(t('acct.bank.imported', { code: s.code }));
                    onImported(s.id);
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('acct.bank.importRows', { n: valid.length })}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {accounts.several && (
          <Field label={t('acct.bankAcc.account')} htmlFor="bank-account">
            <Select
              id="bank-account"
              value={accountId || accounts.mainId}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-8 text-[13px]"
            >
              {accounts.fields[0].options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('acct.bank.file')} htmlFor="bank-file">
            <Input
              id="bank-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setFileName(file.name);
                void file.text().then(load);
              }}
            />
          </Field>
          <Field label={t('acct.bank.paste')} htmlFor="bank-paste">
            <Textarea
              id="bank-paste"
              rows={3}
              value={raw}
              onChange={(e) => load(e.target.value)}
              className="font-mono text-xs"
            />
          </Field>
        </div>
        {table && map && (
          <>
            <fieldset className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-3">
              <legend className="px-1 text-xs font-medium text-fg-subtle">{t('acct.bank.mapping')}</legend>
              {column(t('acct.bank.mapDate'), map.date, (v) => setMap({ ...map, date: v }))}
              {column(t('acct.bank.mapDescription'), map.description, (v) => setMap({ ...map, description: v }))}
              {column(t('acct.bank.mapReference'), map.reference, (v) => setMap({ ...map, reference: v }))}
              <Field label={t('acct.bank.amountMode')} htmlFor="map-mode">
                <Select
                  id="map-mode"
                  value={split ? 'split' : 'signed'}
                  onChange={(e) =>
                    setMap(
                      e.target.value === 'split'
                        ? { ...map, amount: undefined, moneyIn: map.moneyIn ?? 0, moneyOut: map.moneyOut ?? 0 }
                        : { ...map, amount: map.amount ?? 0, moneyIn: undefined, moneyOut: undefined }
                    )
                  }
                  className="h-8 text-[13px]"
                >
                  <option value="signed">{t('acct.bank.signed')}</option>
                  <option value="split">{t('acct.bank.split')}</option>
                </Select>
              </Field>
              {split ? (
                <>
                  {column(t('acct.bank.mapIn'), map.moneyIn, (v) => setMap({ ...map, moneyIn: v }))}
                  {column(t('acct.bank.mapOut'), map.moneyOut, (v) => setMap({ ...map, moneyOut: v }))}
                </>
              ) : (
                column(t('acct.bank.mapAmount'), map.amount, (v) => setMap({ ...map, amount: v }))
              )}
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={cn('text-sm font-medium', valid.length === rows.length ? 'text-success' : 'text-warning')}>
                {t('acct.bank.preview')} · {t('acct.bank.rowsValid', { ok: valid.length, n: rows.length })}
              </p>
              {valid.length < rows.length && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={skipInvalid} onChange={(e) => setSkipInvalid(e.target.checked)} />
                  {t('acct.bank.skipInvalid')}
                </label>
              )}
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-surface-2 text-xs text-fg-subtle">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.je.date')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.je.memo')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.je.reference')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('acct.je.amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r, i) => (
                    <tr key={i} className={cn(!r.ok && 'bg-danger-soft/40')}>
                      <td className="px-3 py-1.5">{r.line.date ? f.date(r.line.date) : '—'}</td>
                      <td className="px-3 py-1.5">
                        {r.line.description}
                        {r.error && <span className="block text-xs text-danger">{t(r.error)}</span>}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-xs">{r.line.reference}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{r.ok ? aed(r.line.amount) : ''}</td>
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
