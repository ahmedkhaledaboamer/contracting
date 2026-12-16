import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { AccountType } from '../../../types/accounting';
import { accountTypes, expenseStatements } from '../../../types/accounting';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { accountingRepository, type AccountRow } from '../repository';
import {
  accountFormSchema,
  accountStatementSchema,
  accountUsageSchema,
  corporateTaxTreatmentSchema,
  renameAccountSchema
} from '../schemas';
import { useAccounts, useCanPost, useTrialBalance } from '../api';
import { useAed } from '../components/booksFormat';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../components/ui/RecordDetails';

type Row = AccountRow & { depth: number; balance: number };

const rowId = (r: Row) => r.id;
const rowCode = (r: Row) => [r.code];

export function ChartOfAccountsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const k = useColumnKit<Row>();
  const canPost = useCanPost();
  const { data, isLoading, isError, refetch } = useAccounts();
  const tb = useTrialBalance({});
  const create = useCommand(accountingRepository.createAccount);
  const rename = useCommand(accountingRepository.renameAccount);
  const setActive = useCommand(accountingRepository.setAccountActive);
  const remove = useCommand(accountingRepository.deleteAccount);
  const setTax = useCommand(accountingRepository.setAccountCorporateTax);
  const setStatement = useCommand(accountingRepository.setAccountStatement);
  const setUsage = useCommand(accountingRepository.setAccountUsage);
  const [using, setUsing] = useState<Row | null>(null);
  const [placing, setPlacing] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Row | null>(null);
  const [taxing, setTaxing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const fail = (error: unknown) => toast.error(errorText(t, error));

  const rows = useMemo<Row[]>(() => {
    const list = data ?? [];
    const depthOf = (id?: string, d = 0): number => {
      const parent = list.find((a) => a.id === id);
      return parent ? depthOf(parent.parentId, d + 1) : d;
    };
    const closing = new Map((tb.data?.rows ?? []).map((r) => [r.accountId, r.closing]));
    // Debit minus credit, rolled up through headers, then shown on each account's own normal side
    // (so a contra account such as accumulated depreciation reduces its header).
    const rawOf = (a: AccountRow): number =>
      a.isHeader ? list.filter((c) => c.parentId === a.id).reduce((s, c) => s + rawOf(c), 0) : (closing.get(a.id) ?? 0);
    return [...list]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((a) => ({ ...a, depth: depthOf(a.parentId), balance: a.normal === 'debit' ? rawOf(a) : -rawOf(a) }));
  }, [data, tb.data]);

  // `?open=<account id or code>` opens the account.
  const details = useOpenRecord(data ? rows : undefined, rowId, { keys: rowCode });
  const accountActions = (r: Row) =>
    canPost ? (
      <div className="flex justify-end gap-1">
        <Button size="xs" variant="ghost" onClick={() => setRenaming(r)}>
          {t('acct.coa.rename')}
        </Button>
        {r.type === 'expense' && (
          <Button size="xs" variant="ghost" onClick={() => setPlacing(r)}>
            {t('acct.coa.statement.action')}
          </Button>
        )}
        {!r.isHeader && !r.systemKey && (
          <Button size="xs" variant="ghost" onClick={() => setUsing(r)}>
            {t('acct.coa.usage.action')}
          </Button>
        )}
        {r.type === 'expense' && !r.isHeader && (
          <Button size="xs" variant="ghost" onClick={() => setTaxing(r)}>
            {t('acct.coa.ct.action')}
          </Button>
        )}
        <Button
          size="xs"
          variant="ghost"
          disabledReason={r.systemKey && r.active ? t('acct.coa.systemAccount') : undefined}
          loading={setActive.pendingInputs.some((i) => i.id === r.id)}
          onClick={() =>
            setActive.mutate(
              { id: r.id, active: !r.active },
              { onSuccess: () => toast.success(t('acct.coa.updated')), onError: fail }
            )
          }
        >
          {r.active ? t('acct.coa.deactivate') : t('acct.coa.activate')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabledReason={
            r.systemKey
              ? t('acct.coa.systemAccount')
              : r.used
                ? t('acct.coa.hasPostings')
                : rows.some((c) => c.parentId === r.id)
                  ? t('acct.err.hasChildren')
                  : undefined
          }
          onClick={() => setDeleting(r)}
        >
          {t('acct.coa.delete')}
        </Button>
      </div>
    ) : null;

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      k.code(t('acct.code'), (r) => r.code),
      {
        id: 'name',
        accessorFn: (r) => f.l(r.name),
        header: t('acct.name'),
        meta: { label: t('acct.name') },
        cell: ({ row }) => (
          <span
            style={{ paddingInlineStart: `${row.original.depth * 1.25}rem` }}
            className={row.original.isHeader ? 'font-semibold text-fg' : 'text-fg-muted'}
          >
            {f.l(row.original.name)}
          </span>
        )
      },
      k.label(
        'type',
        t('acct.type'),
        (r) => r.type,
        (r) => t(`acct.types.${r.type}`)
      ),
      k.text('normal', t('acct.normal'), (r) => t(`acct.normals.${r.normal}`)),
      {
        id: 'balance',
        accessorFn: (r) => r.balance,
        header: t('acct.balance'),
        meta: { label: t('acct.balance'), align: 'end' },
        cell: ({ row }) => (
          <span className={row.original.isHeader ? 'font-semibold tabular-nums' : 'tabular-nums'}>
            {aed(row.original.balance)}
          </span>
        )
      },
      {
        id: 'usage',
        accessorFn: (r) => (r.isHeader ? '' : r.systemKey ? 'auto' : (r.usage?.kind ?? 'unmapped')),
        header: t('acct.coa.usage.column'),
        meta: { label: t('acct.coa.usage.column') },
        cell: ({ row }) => {
          const r = row.original;
          if (r.isHeader || !r.active) return null;
          if (r.systemKey) return <Badge tone="neutral">{t('acct.coa.usage.kind.auto')}</Badge>;
          if (!r.usage && !r.bank) return <Badge tone="warning">{t('acct.coa.usage.kind.unmapped')}</Badge>;
          return r.usage ? (
            <span title={r.usage.reason}>
              <Badge tone={r.usage.kind === 'unused' ? 'neutral' : 'info'}>
                {t(`acct.coa.usage.kind.${r.usage.kind}`)}
              </Badge>
            </span>
          ) : null;
        }
      },
      {
        id: 'corporateTax',
        accessorFn: (r) => r.ctDisallowedPercent ?? 0,
        header: t('acct.coa.ct.column'),
        meta: { label: t('acct.coa.ct.column') },
        cell: ({ row }) =>
          row.original.ctDisallowedPercent ? (
            <Badge tone="warning">
              {t('acct.coa.ct.nonDeductible', { pct: f.percent(row.original.ctDisallowedPercent) })}
            </Badge>
          ) : null
      },
      {
        id: 'status',
        accessorFn: (r) => (r.active ? 'active' : 'inactive'),
        header: t('acct.je.status'),
        meta: { label: t('acct.je.status') },
        cell: ({ row }) => (
          <Badge tone={row.original.active ? 'success' : 'neutral'} dot>
            {t(`acct.status.${row.original.active ? 'active' : 'inactive'}`)}
          </Badge>
        )
      },
      k.actions(accountActions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canPost, rows, setActive.pendingInputs]
  );

  const headers = rows.filter((r) => r.isHeader);

  return (
    <div className={page}>
      <PageHeader
        title={t('acct.coa.title')}
        description={t('acct.coa.subtitle')}
        actions={
          <Button
            size="sm"
            variant="primary"
            icon={<PlusIcon />}
            disabledReason={canPost ? undefined : t('acct.readOnly')}
            onClick={() => setAdding(true)}
          >
            {t('acct.coa.new')}
          </Button>
        }
      />
      <DataTable<Row>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder={t('acct.coa.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'type',
            label: t('acct.type'),
            options: accountTypes.map((v) => ({ value: v, label: t(`acct.types.${v}`) }))
          }
        ]}
        importEntity="accounts"
        exportName="chart-of-accounts"
        exportTitle={t('acct.coa.title')}
        pageSize={100}
      />
      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.name)}`}
          subtitle={
            <Badge tone={details.record.active ? 'success' : 'neutral'} dot>
              {t(`acct.status.${details.record.active ? 'active' : 'inactive'}`)}
            </Badge>
          }
          fields={[
            { label: t('acct.code'), value: details.record.code },
            { label: t('acct.name'), value: f.l(details.record.name) },
            { label: t('acct.type'), value: t(`acct.types.${details.record.type}`) },
            { label: t('acct.normal'), value: t(`acct.normals.${details.record.normal}`) },
            {
              label: t('acct.coa.kind'),
              value: details.record.isHeader ? t('acct.coa.header') : t('acct.coa.posting')
            },
            {
              label: t('acct.coa.parent'),
              value: (() => {
                const parent = rows.find((a) => a.id === details.record?.parentId);
                return parent ? `${parent.code} · ${f.l(parent.name)}` : t('acct.coa.noParent');
              })()
            },
            { label: t('acct.balance'), value: aed(details.record.balance) },
            ...(details.record.type === 'expense'
              ? [
                  {
                    label: t('acct.coa.statement.label'),
                    value: t(`acct.coa.statement.${details.record.statement ?? 'operating'}`)
                  }
                ]
              : []),
            ...(details.record.type === 'expense' && !details.record.isHeader
              ? [
                  {
                    label: t('acct.coa.ct.column'),
                    value: details.record.ctDisallowedPercent
                      ? t('acct.coa.ct.nonDeductible', { pct: f.percent(details.record.ctDisallowedPercent) })
                      : t('acct.coa.ct.deductible')
                  }
                ]
              : [])
          ]}
          links={
            details.record.isHeader
              ? []
              : [
                  {
                    label: t('acct.ledger.title'),
                    to: `/finance/ledger?account=${encodeURIComponent(details.record.id)}`
                  }
                ]
          }
          actions={accountActions(details.record)}
        />
      )}

      <FormDialog
        schema={accountFormSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('acct.coa.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        initial={{ kind: 'posting', parentId: '', type: '' }}
        fields={[
          { name: 'code', label: t('acct.code'), required: true, placeholder: '6950' },
          {
            name: 'type',
            label: t('acct.type'),
            type: 'select',
            required: true,
            options: accountTypes.map((v) => ({ value: v, label: t(`acct.types.${v}`) }))
          },
          { name: 'nameEn', label: t('acct.coa.nameEn'), required: true },
          { name: 'nameAr', label: t('acct.coa.nameAr'), required: true },
          {
            name: 'parentId',
            label: t('acct.coa.parent'),
            type: 'select',
            options: [
              { value: '', label: t('acct.coa.noParent') },
              ...headers.map((h) => ({ value: h.id, label: `${h.code} · ${f.l(h.name)}` }))
            ]
          },
          {
            name: 'kind',
            label: t('acct.coa.kind'),
            type: 'select',
            options: [
              { value: 'posting', label: t('acct.coa.posting') },
              { value: 'header', label: t('acct.coa.header') }
            ]
          }
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              code: v.code,
              nameEn: v.nameEn,
              nameAr: v.nameAr,
              type: v.type as AccountType,
              parentId: v.parentId || undefined,
              isHeader: v.kind === 'header'
            },
            {
              onSuccess: (a) => {
                setAdding(false);
                toast.success(t('acct.coa.created', { code: a.code }));
              },
              onError: fail
            }
          )
        }
      />
      <FormDialog
        key={renaming?.id ?? 'none'}
        schema={renameAccountSchema}
        serverError={rename.error}
        open={renaming !== null}
        onClose={() => setRenaming(null)}
        title={t('acct.coa.rename')}
        description={renaming ? `${renaming.code}` : undefined}
        submitLabel={t('common.save')}
        busy={rename.isPending}
        initial={{ nameEn: renaming?.name.en ?? '', nameAr: renaming?.name.ar ?? '' }}
        fields={[
          { name: 'nameEn', label: t('acct.coa.nameEn'), required: true, full: true },
          { name: 'nameAr', label: t('acct.coa.nameAr'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          renaming &&
          rename.mutate(
            { id: renaming.id, ...v },
            {
              onSuccess: () => {
                setRenaming(null);
                toast.success(t('acct.coa.updated'));
              },
              onError: fail
            }
          )
        }
      />
      <FormDialog
        key={`use-${using?.id ?? 'none'}`}
        schema={accountUsageSchema}
        serverError={setUsage.error}
        open={using !== null}
        onClose={() => setUsing(null)}
        title={t('acct.coa.usage.title', { code: using?.code ?? '' })}
        description={t('acct.coa.usage.hint')}
        submitLabel={t('common.save')}
        busy={setUsage.isPending}
        initial={{ kind: using?.usage?.kind ?? 'manual', reason: using?.usage?.reason ?? '' }}
        fields={[
          {
            name: 'kind',
            label: t('acct.coa.usage.column'),
            type: 'select',
            required: true,
            full: true,
            options: (['manual', 'unused', 'none'] as const).map((v) => ({
              value: v,
              label: t(`acct.coa.usage.kind.${v === 'none' ? 'unmapped' : v}`)
            }))
          },
          { name: 'reason', label: t('acct.coa.usage.reason'), type: 'textarea', full: true }
        ]}
        onSubmit={(v) =>
          using &&
          setUsage.mutate(
            { id: using.id, kind: v.kind === 'none' ? null : v.kind, reason: v.reason },
            {
              onSuccess: () => {
                setUsing(null);
                toast.success(t('acct.coa.updated'));
              },
              onError: fail
            }
          )
        }
      />
      <FormDialog
        key={`ct-${taxing?.id ?? 'none'}`}
        schema={corporateTaxTreatmentSchema}
        serverError={setTax.error}
        open={taxing !== null}
        onClose={() => setTaxing(null)}
        title={t('acct.coa.ct.title', { code: taxing?.code ?? '' })}
        description={t('acct.coa.ct.hint')}
        submitLabel={t('common.save')}
        busy={setTax.isPending}
        initial={{ disallowedPercent: String(taxing?.ctDisallowedPercent ?? 0) }}
        fields={[
          {
            name: 'disallowedPercent',
            label: t('acct.coa.ct.percent'),
            type: 'percent',
            required: true,
            full: true
          }
        ]}
        onSubmit={(v) =>
          taxing &&
          setTax.mutate(
            { id: taxing.id, disallowedPercent: Number(v.disallowedPercent) },
            {
              onSuccess: () => {
                setTaxing(null);
                toast.success(t('acct.coa.updated'));
              },
              onError: fail
            }
          )
        }
      />
      <FormDialog
        key={`st-${placing?.id ?? 'none'}`}
        schema={accountStatementSchema}
        serverError={setStatement.error}
        open={placing !== null}
        onClose={() => setPlacing(null)}
        title={t('acct.coa.statement.title', { code: placing?.code ?? '' })}
        description={placing?.isHeader ? t('acct.coa.statement.headerHint') : undefined}
        submitLabel={t('common.save')}
        busy={setStatement.isPending}
        initial={{ statement: placing?.statement ?? 'operating' }}
        fields={[
          {
            name: 'statement',
            label: t('acct.coa.statement.label'),
            type: 'select',
            required: true,
            full: true,
            options: ['operating' as const, ...expenseStatements].map((v) => ({
              value: v,
              label: t(`acct.coa.statement.${v}`)
            }))
          }
        ]}
        onSubmit={({ statement }) =>
          placing &&
          setStatement.mutate(
            { id: placing.id, statement: statement === 'operating' ? null : statement },
            {
              onSuccess: () => {
                setPlacing(null);
                toast.success(t('acct.coa.updated'));
              },
              onError: fail
            }
          )
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('acct.coa.deleteTitle', { code: deleting?.code ?? '' })}
        description={t('acct.coa.deleteBody')}
        confirmLabel={t('acct.coa.delete')}
        tone="danger"
        onConfirm={() =>
          deleting &&
          remove.mutate(
            { id: deleting.id },
            {
              onSuccess: () => {
                setDeleting(null);
                toast.success(t('acct.coa.deleted'));
              },
              onError: fail
            }
          )
        }
      />
    </div>
  );
}
