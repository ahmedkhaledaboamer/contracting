import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { Payment } from '../../../types/backoffice';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useClientById } from '../../../hooks/useLookups';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { issued, openBalance } from '../../../utils/finance';
import { useInvoices } from '../../backoffice/api';

interface Due {
  id: string;
  date: string;
  kind: 'invoice' | 'proforma' | 'cheque';
  code: string;
  clientId: string;
  amount: number;
}

/** FIN-07: what customers owe and their cheques, by the day each falls due. */
export function DuesTable({ payments }: { payments: Payment[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const clientById = useClientById();
  const k = useColumnKit<Due>();
  const { data, isLoading, isError, refetch } = useInvoices();
  const rows = useMemo<Due[]>(
    () =>
      [
        ...(data ?? [])
          .filter((i) => (issued(i) || i.status === 'proforma') && openBalance(i) > 0.004)
          .map((i): Due => ({
            id: i.id,
            date: i.dueDate,
            kind: i.status === 'proforma' ? 'proforma' : 'invoice',
            code: i.code,
            clientId: i.clientId,
            amount: openBalance(i)
          })),
        ...payments
          .filter((p) => p.status === 'pending' && p.cheque)
          .map((p): Due => ({
            id: p.id,
            date: p.cheque!.dueDate,
            kind: 'cheque',
            code: p.cheque!.number,
            clientId: p.clientId ?? '',
            amount: p.amount
          }))
      ].sort((a, b) => a.date.localeCompare(b.date)),
    [data, payments]
  );
  const columns = useMemo<ColumnDef<Due>[]>(
    () => [
      k.date('date', t('finance.inv.due'), (r) => r.date),
      k.label(
        'month',
        t('finance.dues.month'),
        (r) => r.date.slice(0, 7),
        (r) => f.date(r.date, 'month')
      ),
      k.label(
        'kind',
        t('finance.dues.kind'),
        (r) => r.kind,
        (r) => t(`finance.dues.${r.kind}`)
      ),
      k.code(t('finance.dues.code'), (r) => r.code),
      k.text('client', t('finance.inv.client'), (r) => f.l(clientById(r.clientId)?.name) || '—', true),
      k.money('amount', t('finance.pay.amount'), (r) => r.amount)
    ],
    [k, t, f, clientById]
  );
  return (
    <DataTable<Due>
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      exportName="dues"
      exportTitle={t('finance.dues.title')}
      canExport={can('finance', 'export')}
      searchPlaceholder={t('finance.pay.search')}
      initialSorting={[{ id: 'date', desc: false }]}
      filters={[
        {
          columnId: 'kind',
          label: t('finance.dues.kind'),
          options: (['invoice', 'proforma', 'cheque'] as const).map((v) => ({
            value: v,
            label: t(`finance.dues.${v}`)
          }))
        }
      ]}
      emptyState={<EmptyState icon={CalendarIcon} title={t('finance.dues.empty')} />}
    />
  );
}
