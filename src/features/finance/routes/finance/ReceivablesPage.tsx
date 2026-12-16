import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { WalletIcon } from 'lucide-react';
import type { Invoice } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { openBalance, issued } from '../../../../utils/finance';
import { Link, useNavigate } from '@tanstack/react-router';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useInvoices, usePayments } from '../../../backoffice/api';
import { currentTime } from '../../../../lib/dates';
import { page } from '../../../../lib/layout';
import { useClientById, useProjectCode } from '../../../../hooks/useLookups';
import { SegmentedControl } from '../../../../components/ui/SegmentedControl';
import { useContracts } from '../../../handoff/api';
import { type InstallmentAgingRow, installmentAging, agingBuckets } from '../../aging';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseInvoicesSearch, matchesInvoiceSearch } from '../../../../lib/drilldownSearch';
import { FilterChips } from '../../../../components/ui/FilterChips';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useScopeLookups } from '../../../../hooks/useScopeDrilldown';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { useInvoiceChips } from './shared';
import { Button } from '../../../../components/ui/Button';
import { mayCall } from '../../../../lib/accessPolicy';
import { useCreditByClient } from '../../../backoffice/api';
import { CreditHoldBadge } from '../../components/CreditControl';
import { PromiseBadge, PromiseDialog, ProvisionCard } from '../../components/CreditCollections';

interface ClientBalance {
  clientId: string;
  invoices: number;
  cur: number;
  b0: number;
  b1: number;
  b2: number;
  b3: number;
  total: number;
  /** The client's open invoices (installments), oldest due first. */
  open: Invoice[];
}

const byClient = (r: ClientBalance) => r.clientId;
const daysPastDue = (i: Invoice) =>
  Math.max(0, Math.floor((currentTime() - new Date(i.dueDate).getTime()) / 86_400_000));

/** Open balances by client and age bucket. */
function clientBalances(invoices: Invoice[]): ClientBalance[] {
  const map = new Map<string, ClientBalance>();
  invoices.forEach((i) => {
    const row = map.get(i.clientId) ?? {
      clientId: i.clientId,
      invoices: 0,
      cur: 0,
      b0: 0,
      b1: 0,
      b2: 0,
      b3: 0,
      total: 0,
      open: []
    };
    const days = (currentTime() - new Date(i.dueDate).getTime()) / 86_400_000;
    const v = openBalance(i);
    const key = days <= 0 ? 'cur' : days <= 30 ? 'b0' : days <= 60 ? 'b1' : days <= 90 ? 'b2' : 'b3';
    row[key] += v;
    row.total += v;
    row.invoices += 1;
    row.open.push(i);
    map.set(i.clientId, row);
  });
  const rows = [...map.values()];
  rows.forEach((r) => r.open.sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
  return rows;
}

type AgingView = 'client' | 'installment';

export function ReceivablesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<ClientBalance>();
  const { data, isLoading, isError, refetch } = useInvoices();
  const [view, setView] = useState<AgingView>('client');
  const drill = useDrilldownSearch(parseInvoicesSearch);
  const chips = useInvoiceChips(drill.search);
  const lookups = useScopeLookups();
  const credit = useCreditByClient();

  /** Every open balance by client: the details of a client row are looked up here, not in the filtered page. */
  const allRows = useMemo(
    () => (data ? clientBalances(data.filter((i) => issued(i) && openBalance(i) > 0)) : undefined),
    [data]
  );
  const details = useOpenRecord(allRows, byClient);

  const rows = useMemo<ClientBalance[]>(
    () =>
      clientBalances(
        (data ?? []).filter((i) => issued(i) && openBalance(i) > 0 && matchesInvoiceSearch(i, drill.search, lookups))
      ),
    [data, drill.search, lookups]
  );
  const total = (key: 'cur' | 'b0' | 'b1' | 'b2' | 'b3' | 'total') =>
    f.money(
      rows.reduce((s, r) => s + r[key], 0),
      { compact: true }
    );

  const columns = useMemo<ColumnDef<ClientBalance>[]>(
    () => [
      k.client(t('finance.inv.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.number('invoices', t('finance.ar.invoices'), (r) => r.invoices),
      k.money('cur', t('finance.ar.cur'), (r) => r.cur),
      k.money('b0', t('finance.ar.b0'), (r) => r.b0),
      k.money('b1', t('finance.ar.b1'), (r) => r.b1),
      k.money('b2', t('finance.ar.b2'), (r) => r.b2),
      k.money('b3', t('finance.ar.b3'), (r) => r.b3),
      k.money('total', t('finance.ar.total'), (r) => r.total),
      // ACC-07: the credit limit and the hold badge.
      k.label(
        'limit',
        t('finance.credit.limit'),
        (r) => String(credit.get(r.clientId)?.creditLimit ?? ''),
        (r) => {
          const limit = credit.get(r.clientId)?.creditLimit;
          return limit === null || limit === undefined ? '—' : f.money(limit, { compact: true });
        }
      ),
      {
        id: 'credit',
        header: t('finance.credit.title'),
        accessorFn: (r) => (credit.get(r.clientId)?.onHold ? 'held' : 'clear'),
        filterFn: 'equalsString',
        meta: {
          label: t('finance.credit.title'),
          exportValue: (r) => (credit.get(r.clientId)?.onHold ? t('finance.credit.held') : t('finance.credit.clear'))
        },
        cell: ({ row }) => <CreditHoldBadge status={credit.get(row.original.clientId)} />
      }
    ],

    [k, t, f, credit]
  );

  return (
    <div className={page}>
      <PageHeader title={t('finance.ar.title')} description={t('finance.ar.subtitle')} />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.ar.total'), value: total('total') },
          { label: t('finance.ar.cur'), value: total('cur') },
          { label: t('finance.ar.b0'), value: total('b0') },
          { label: t('finance.ar.b1'), value: total('b1') },
          { label: t('finance.ar.b3'), value: total('b3') }
        ]}
      />

      <SegmentedControl<AgingView>
        ariaLabel={t('finance.ar.view')}
        value={view}
        onChange={setView}
        options={[
          { value: 'client', label: t('finance.ar.byClient') },
          { value: 'installment', label: t('finance.ar.byInstallment') }
        ]}
      />

      {view === 'client' ? (
        <DataTable<ClientBalance>
          data={rows}
          columns={columns}
          getRowId={(r) => r.clientId}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          pinned={['client']}
          exportName="receivables"
          exportTitle={t('finance.ar.title')}
          canExport={can('finance', 'export')}
          searchPlaceholder={t('finance.inv.search')}
          initialSorting={[{ id: 'total', desc: true }]}
          onRowClick={details.open}
          emptyState={<EmptyState icon={WalletIcon} title={t('finance.ar.emptyTitle')} />}
        />
      ) : (
        <InstallmentAgingTable
          invoices={data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
      <ProvisionCard />
      <ClientReceivablesDetails balance={details.record} onClose={details.close} />
    </div>
  );
}

/** One client's receivables: totals by age and each open installment, linked to its invoice. */
function ClientReceivablesDetails({ balance, onClose }: { balance: ClientBalance | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const projectCode = useProjectCode();
  const credit = useCreditByClient();
  const { role } = usePermission();
  const canPromise = mayCall(role, 'finance', 'addPaymentPromise', false);
  const [promising, setPromising] = useState<Invoice | null>(null);
  if (!balance) return <RecordDetails open={false} onClose={onClose} title="" fields={[]} />;
  const name = f.l(clientById(balance.clientId)?.name) || balance.clientId;
  const status = credit.get(balance.clientId);
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${name} · ${t('finance.ar.title')}`}
      subtitle={t('finance.inv.count', { n: f.number(balance.invoices) })}
      fields={[
        { label: t('finance.inv.client'), value: name },
        { label: t('finance.ar.total'), value: f.money(balance.total) },
        { label: t('finance.ar.b0'), value: f.money(balance.b0) },
        { label: t('finance.ar.b1'), value: f.money(balance.b1) },
        { label: t('finance.ar.b2'), value: f.money(balance.b2) },
        { label: t('finance.ar.b3'), value: f.money(balance.b3) },
        ...(status
          ? [
              {
                label: t('finance.credit.limit'),
                value: status.creditLimit === null ? t('finance.credit.noLimit') : f.money(status.creditLimit)
              },
              { label: t('finance.credit.exposure'), value: f.money(status.exposure) },
              {
                label: t('finance.credit.title'),
                value: status.onHold
                  ? `${t('finance.credit.held')}: ${status.reasons.map((r) => t(`finance.credit.reasons.${r}`)).join(' · ')}`
                  : t('finance.credit.clear')
              }
            ]
          : [])
      ]}
      links={[
        { label: name, to: `/clients/${encodeURIComponent(balance.clientId)}` },
        {
          label: t('finDetails.clientInvoices'),
          to: `/finance/invoices?client=${encodeURIComponent(balance.clientId)}&status=open`
        }
      ]}
    >
      <section>
        <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('finance.ar.openInstallments')}</h3>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('finance.inv.code')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('finance.ar.installment')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('finance.inv.due')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('finance.ar.daysOverdue')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('finance.inv.balance')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('finance.promise.title')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {balance.open.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2">
                    <Link
                      to="/finance/invoices"
                      search={{ open: i.id }}
                      onClick={onClose}
                      className="font-medium text-accent hover:underline"
                    >
                      {i.code}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    {f.l(i.label)}
                    {i.projectId ? <span className="text-fg-subtle"> · {projectCode(i.projectId)}</span> : null}
                  </td>
                  <td className="px-3 py-2">{f.date(i.dueDate)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(daysPastDue(i))}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.money(openBalance(i))}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(i.promises ?? []).map((p) => (
                        <PromiseBadge key={p.id} promise={p} />
                      ))}
                      {canPromise && daysPastDue(i) > 0 && (
                        <Button size="xs" variant="ghost" onClick={() => setPromising(i)}>
                          {t('finance.promise.add')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <PromiseDialog invoice={promising} onClose={() => setPromising(null)} />
    </RecordDetails>
  );
}

/** Receivables aging per installment: each open (or, optionally, paid) invoice with its days overdue and bucket. */
function InstallmentAgingTable({
  invoices,
  isLoading,
  isError,
  onRetry
}: {
  invoices: Invoice[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<InstallmentAgingRow>();
  const projectCode = useProjectCode();
  const navigate = useNavigate();
  const payments = usePayments();
  const contracts = useContracts();
  const [includePaid, setIncludePaid] = useState(false);
  const contractCode = useCallback(
    (id?: string) => (id ? (contracts.data?.find((c) => c.id === id)?.code ?? '—') : '—'),
    [contracts.data]
  );
  const rows = useMemo(
    () => installmentAging(invoices, payments.data ?? [], new Date(currentTime()).toISOString(), { includePaid }),
    [invoices, payments.data, includePaid]
  );
  const bucketText = useCallback(
    (r: InstallmentAgingRow) =>
      r.bucket
        ? t(`finance.ar.${r.bucket}`)
        : r.daysOverdue > 0
          ? t('finance.ar.paidLate', { n: f.number(r.daysOverdue) })
          : t('finance.ar.paidOnTime'),
    [t, f]
  );

  const columns = useMemo<ColumnDef<InstallmentAgingRow>[]>(
    () => [
      k.code(t('finance.inv.code'), (r) => r.code),
      k.client(t('finance.inv.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.code(t('finance.ar.ref'), (r) => (r.projectId ? projectCode(r.projectId) : contractCode(r.contractId)), 'ref'),
      k.text('installment', t('finance.ar.installment'), (r) => f.l(r.label), true),
      k.date('due', t('finance.inv.due'), (r) => r.dueDate),
      k.money('amount', t('finance.inv.total'), (r) => r.amount),
      k.money('paid', t('finance.inv.paid'), (r) => r.paid),
      k.money('outstanding', t('finance.ar.outstanding'), (r) => r.outstanding),
      k.number('daysOverdue', t('finance.ar.daysOverdue'), (r) => r.daysOverdue),
      k.label('bucket', t('finance.ar.bucket'), (r) => r.bucket ?? 'paid', bucketText),
      k.date('lastPaid', t('finance.ar.lastPaid'), (r) => r.lastPaidAt)
    ],
    [k, t, f, projectCode, contractCode, bucketText]
  );

  return (
    <div className="space-y-3">
      <label className="flex w-fit items-center gap-2 text-sm text-fg-muted">
        <input type="checkbox" checked={includePaid} onChange={(e) => setIncludePaid(e.target.checked)} />
        {t('finance.ar.includePaid')}
      </label>
      <DataTable<InstallmentAgingRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.invoiceId}
        // Each installment is an invoice: the row opens it.
        onRowClick={(r) => void navigate({ to: '/finance/invoices', search: { open: r.invoiceId } })}
        isLoading={isLoading || payments.isLoading}
        isError={isError}
        onRetry={onRetry}
        pinned={['code']}
        exportName="receivables-by-installment"
        exportTitle={`${t('finance.ar.title')} · ${t('finance.ar.byInstallment')}`}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('finance.inv.search')}
        initialSorting={[{ id: 'daysOverdue', desc: true }]}
        filters={[
          {
            columnId: 'bucket',
            label: t('finance.ar.bucket'),
            options: agingBuckets.map((b) => ({ value: b, label: t(`finance.ar.${b}`) }))
          }
        ]}
        emptyState={<EmptyState icon={WalletIcon} title={t('finance.ar.emptyTitle')} />}
      />
    </div>
  );
}
