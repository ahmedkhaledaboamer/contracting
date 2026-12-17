import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileUpIcon, LockIcon, PlusIcon, UnlockIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { AccountingPeriod, JournalEntry } from '../../../types/accounting';
import { journalSources } from '../../../types/accounting';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Tabs } from '../../../components/ui/Tabs';
import { accountingRepository } from '../repository';
import { useAccounts, useCanPost, useEntries, usePeriods } from '../api';
import { EntryDialog } from '../components/EntryDialog';
import { PeriodCloseDialog, PeriodReopenDialog } from '../components/PeriodDialogs';
import { EntryEditor } from '../components/EntryEditor';
import { JournalImportDialog } from '../components/JournalImportDialog';
import { useAedColumn } from '../components/booksFormat';
import { OpeningBalanceApprovals } from '../../migration/components/OpeningBalanceApprovals';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { accountsUnder, matchesJournalSearch, parseJournalSearch } from '../../../lib/drilldownSearch';

const entryId = (e: JournalEntry) => e.id;
const entryCode = (e: JournalEntry) => [e.code];
const periodId = (p: AccountingPeriod) => p.id;

type Row = JournalEntry & { amount: number };

export function JournalPage() {
  const { t } = useTranslation();
  const canPost = useCanPost();
  const [tab, setTab] = useState<'entries' | 'periods'>('entries');
  const [creating, setCreating] = useState(false);
  // `?open=<entry id or code>` opens the entry; a missing one says so.
  const entries = useEntries();
  const opened = useOpenRecord(entries.data, entryId, { keys: entryCode });
  const [, setOpen] = useRecordParam();
  const periods = usePeriods();
  // `?period=<YYYY-MM>` opens an accounting period on its tab.
  const period = useOpenRecord(periods.data, periodId, { param: 'period' });
  const shownTab = period.record ? 'periods' : tab;
  // Quick New › Journal entry: the Accountant gets the editor at once; read-only roles are told why.
  usePendingForm('journal', () => (canPost ? setCreating(true) : toast.info(t('acct.readOnly'))));

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.je.title')}
        description={t('acct.je.subtitle')}
        actions={
          <Button
            size="sm"
            variant="primary"
            icon={<PlusIcon />}
            disabledReason={canPost ? undefined : t('acct.readOnly')}
            onClick={() => setCreating(true)}
          >
            {t('acct.je.new')}
          </Button>
        }
      />
      <OpeningBalanceApprovals />
      <Tabs
        tabs={[
          { id: 'entries', label: t('acct.je.tabEntries') },
          { id: 'periods', label: t('acct.je.tabPeriods') }
        ]}
        value={shownTab}
        onChange={setTab}
      />
      {shownTab === 'entries' ? (
        <EntriesTable onOpen={setOpen} />
      ) : (
        <PeriodsTable onOpen={period.open} opened={period.record} onClose={period.close} />
      )}
      {creating && (
        <EntryEditor
          open
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            setOpen(id);
          }}
        />
      )}
      <EntryDialog entryId={opened.record?.id ?? null} onClose={opened.close} onOpen={setOpen} />
    </div>
  );
}

function EntriesTable({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<Row>();
  const amount = useAedColumn();
  const { data, isLoading, isError, refetch } = useEntries();
  const accounts = useAccounts();
  // FIN-02: a dashboard total opens the entries behind it (`?from=&to=&account=&source=`).
  const drill = useDrilldownSearch(parseJournalSearch);
  const { search } = drill;
  const accountIds = useMemo(
    () => (search.account ? accountsUnder(accounts.data ?? [], search.account) : undefined),
    [accounts.data, search.account]
  );
  const rows = useMemo<Row[]>(
    () =>
      (data ?? [])
        .filter((e) => matchesJournalSearch(e, search, accountIds))
        .map((e) => ({ ...e, amount: e.lines.reduce((s, l) => s + l.debit, 0) })),
    [data, search, accountIds]
  );
  const canPost = useCanPost();
  const [importing, setImporting] = useState(false);
  const post = useCommand(accountingRepository.postEntry);
  const [posting, setPosting] = useState(false);
  /** Posts the selected drafts one after the other; the ones refused stay drafts. */
  const postAll = async (drafts: Row[], clear: () => void) => {
    setPosting(true);
    let posted = 0;
    let refused: unknown;
    for (const draft of drafts) {
      try {
        await post.mutateAsync({ id: draft.id });
        posted++;
      } catch (error) {
        refused ??= error;
      }
    }
    setPosting(false);
    clear();
    if (posted) toast.success(t('acct.imp.posted', { n: f.number(posted) }));
    if (refused) toast.error(errorText(t, refused));
  };
  const account = (accounts.data ?? []).find((a) => a.code === search.account);
  const chips: FilterChip[] = [
    ...(search.from ? [{ key: 'from', label: t('drill.fromDate'), value: f.date(search.from) }] : []),
    ...(search.to ? [{ key: 'to', label: t('drill.toDate'), value: f.date(search.to) }] : []),
    ...(search.account
      ? [
          {
            key: 'account',
            label: t('drill.account'),
            value: account ? `${account.code} · ${f.l(account.name)}` : search.account
          }
        ]
      : []),
    ...(search.source ? [{ key: 'source', label: t('acct.je.source'), value: t(`acct.sources.${search.source}`) }] : [])
  ];
  const codeOf = (id?: string) => rows.find((r) => r.id === id)?.code ?? '';

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      k.code(t('acct.code'), (r) => r.code),
      k.date('date', t('acct.je.date'), (r) => r.date),
      k.text('reference', t('acct.je.reference'), (r) => r.reference),
      {
        id: 'memo',
        accessorFn: (r) => r.memo,
        header: t('acct.je.memo'),
        meta: { label: t('acct.je.memo') },
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg">{row.original.memo}</span>
            {row.original.reversalOf && (
              <Badge tone="info">{t('acct.je.reversalOf', { code: codeOf(row.original.reversalOf) })}</Badge>
            )}
            {row.original.reversedBy && (
              <Badge tone="warning">{t('acct.je.reversedBy', { code: codeOf(row.original.reversedBy) })}</Badge>
            )}
          </span>
        )
      },
      k.label(
        'source',
        t('acct.je.source'),
        (r) => r.source,
        (r) => t(`acct.sources.${r.source}`)
      ),
      k.label(
        'status',
        t('acct.je.status'),
        (r) => r.status,
        (r) => t(`acct.status.${r.status}`)
      ),
      amount<Row>('amount', t('acct.je.amount'), (r) => r.amount)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, amount, rows]
  );

  return (
    <>
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'from')} onClear={drill.clear} />
      <DataTable<Row>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        onRowClick={(r) => onOpen(r.id)}
        searchPlaceholder={t('acct.je.search')}
        filters={[
          {
            columnId: 'status',
            label: t('acct.je.status'),
            options: (['draft', 'posted'] as const).map((s) => ({ value: s, label: t(`acct.status.${s}`) }))
          },
          {
            columnId: 'source',
            label: t('acct.je.source'),
            options: journalSources.map((s) => ({ value: s, label: t(`acct.sources.${s}`) }))
          }
        ]}
        exportName="journal"
        importEntity="openingBalances"
        exportTitle={t('acct.je.title')}
        toolbar={
          <>
            {canPost && (
              <Button size="sm" variant="secondary" icon={<FileUpIcon />} onClick={() => setImporting(true)}>
                {t('table.importExcel')}
              </Button>
            )}
          </>
        }
        bulkActions={(selected, clear) => {
          const drafts = selected.filter((r) => r.status === 'draft');
          return canPost && drafts.length > 0 ? (
            <Button size="xs" variant="primary" loading={posting} onClick={() => void postAll(drafts, clear)}>
              {t('acct.imp.postDrafts', { n: f.number(drafts.length) })}
            </Button>
          ) : null;
        }}
      />
      {importing && <JournalImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

function PeriodsTable({
  onOpen,
  opened,
  onClose
}: {
  onOpen: (p: AccountingPeriod) => void;
  opened: AccountingPeriod | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<AccountingPeriod>();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const canPost = useCanPost();
  const { data, isLoading, isError, refetch } = usePeriods();
  const entries = useEntries();
  const closeYear = useCommand(accountingRepository.closeYear);
  const [closing, setClosing] = useState<AccountingPeriod | null>(null);
  const [reopening, setReopening] = useState<AccountingPeriod | null>(null);
  const canReopen = role === 'gm' || role === 'ceo';
  const fail = (error: unknown) => toast.error(errorText(t, error));

  const yearClosed = (year: string) =>
    (entries.data ?? []).some((e) => e.source === 'yearClose' && e.sourceId === year && !e.reversalOf && !e.reversedBy);

  const periodActions = (r: AccountingPeriod) =>
    r.closed ? (
      <div className="flex justify-end gap-1">
        {r.id.endsWith('-12') && canReopen && !yearClosed(r.id.slice(0, 4)) && (
          <Button
            size="xs"
            variant="ghost"
            icon={<LockIcon />}
            loading={closeYear.isPending}
            onClick={() =>
              closeYear.mutate(
                { year: r.id.slice(0, 4) },
                {
                  onSuccess: (e) => toast.success(t('acct.close.yearClosed', { code: e.code })),
                  onError: fail
                }
              )
            }
          >
            {t('acct.close.year', { year: r.id.slice(0, 4) })}
          </Button>
        )}
        <Button
          size="xs"
          variant="ghost"
          icon={<UnlockIcon />}
          disabledReason={canReopen ? undefined : t('acct.period.reopenOnly')}
          onClick={() => setReopening(r)}
        >
          {t('acct.period.reopen')}
        </Button>
      </div>
    ) : canReopen ? (
      <Button
        size="xs"
        variant="ghost"
        icon={<LockIcon />}
        disabledReason={r.closeRequest?.status === 'pending' ? undefined : t('acct.close.notRequested')}
        onClick={() => setClosing(r)}
      >
        {t('acct.period.close')}
      </Button>
    ) : (
      <Button
        size="xs"
        variant="ghost"
        icon={<LockIcon />}
        disabledReason={canPost ? undefined : t('acct.readOnly')}
        onClick={() => setClosing(r)}
      >
        {t('acct.close.ask')}
      </Button>
    );

  const columns = useMemo<ColumnDef<AccountingPeriod>[]>(
    () => [
      k.code(t('acct.period.month'), (r) => r.id),
      {
        id: 'state',
        accessorFn: (r) => (r.closed ? 'closed' : 'open'),
        header: t('acct.je.status'),
        meta: { label: t('acct.je.status') },
        cell: ({ row }) => (
          <Badge tone={row.original.closed ? 'neutral' : 'success'} dot>
            {row.original.closeRequest?.status === 'pending' && !row.original.closed
              ? t('acct.close.waiting')
              : t(`acct.status.${row.original.closed ? 'closed' : 'open'}`)}
          </Badge>
        )
      },
      k.text('closedBy', '', (r) =>
        r.closed && r.closedAt
          ? t('acct.period.closedBy', { name: f.l(employeeById(r.closedBy)?.name), date: f.date(r.closedAt) })
          : ''
      ),
      k.actions(periodActions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canPost, canReopen, closeYear.isPending, entries.data, employeeById]
  );

  return (
    <>
      <DataTable<AccountingPeriod>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        onRowClick={onOpen}
        pageSize={12}
      />
      {opened && (
        <RecordDetails
          open
          onClose={onClose}
          title={`${t('acct.period.month')} · ${opened.id}`}
          subtitle={
            <Badge tone={opened.closed ? 'neutral' : 'success'} dot>
              {t(`acct.status.${opened.closed ? 'closed' : 'open'}`)}
            </Badge>
          }
          fields={[
            { label: t('acct.period.month'), value: opened.id },
            { label: t('acct.je.status'), value: t(`acct.status.${opened.closed ? 'closed' : 'open'}`) },
            ...(opened.closed && opened.closedAt
              ? [
                  {
                    label: t('acct.status.closed'),
                    value: t('acct.period.closedBy', {
                      name: f.l(employeeById(opened.closedBy)?.name),
                      date: f.date(opened.closedAt)
                    }),
                    full: true
                  }
                ]
              : [])
          ]}
          actions={periodActions(opened)}
        />
      )}
      {closing && <PeriodCloseDialog period={closing} deciding={canReopen} onClose={() => setClosing(null)} />}
      {reopening && <PeriodReopenDialog period={reopening} onClose={() => setReopening(null)} />}
    </>
  );
}
