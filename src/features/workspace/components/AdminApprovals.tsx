import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { CheckIcon, InboxIcon, XIcon } from 'lucide-react';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useInvoices, useLeave, usePayments, usePetty } from '../../backoffice/api';
import { adminRows, raisedByMe, useCanDecideAdmin, type AdminRow } from '../adminRows';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { workspaceRepository } from '../../../features/workspace/repository';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { useEmployeeById } from '../../../hooks/useLookups';
import { ChainSummary } from '../../security/components/ChainSteps';
import { heldSteps, useRecordChains } from '../../security/chainHooks';

const adminKey = (r: AdminRow) => r.key;
const adminKeys = (r: AdminRow) => [r.id, r.code];

export function AdminApprovals() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<AdminRow>();
  const { can, user } = usePermission();
  const canDecide = useCanDecideAdmin();
  const leave = useLeave();
  const petty = usePetty();
  const pays = usePayments();
  const invs = useInvoices();
  const seesMoney = can('finance', 'view') || can('management', 'approve');
  const rows = useMemo(
    () =>
      adminRows(leave.data ?? [], petty.data ?? [], pays.data ?? [], invs.data ?? []).filter((r) =>
        r.kind === 'leave' ? canDecide(r) : seesMoney
      ),
    [leave.data, petty.data, pays.data, invs.data, canDecide, seesMoney]
  );
  const loaded = Boolean(leave.data || petty.data || pays.data || invs.data);
  // ROL-06: the approval chain of each pending expense, payment and invoice.
  const pendingOf = (kind: AdminRow['kind']) =>
    rows.filter((r) => r.kind === kind && r.status === 'pending').map((r) => r.id);
  const chains = {
    leave: {},
    petty: useRecordChains('pettyCash', pendingOf('petty'), petty.dataUpdatedAt),
    payment: useRecordChains('payment', pendingOf('payment'), pays.dataUpdatedAt),
    invoice: useRecordChains('invoice', pendingOf('invoice'), invs.dataUpdatedAt)
  } as Record<AdminRow['kind'], ReturnType<typeof useRecordChains>>;
  const details = useOpenRecord(loaded ? rows : undefined, adminKey, { keys: adminKeys });
  const recordLinks = useRecordLinks();
  const employeeById = useEmployeeById();
  const decide = useCommand(
    workspaceRepository.decideAdmin,
    ({ list, approve }: { list: AdminRow[]; approve: boolean }) => ({
      items: list.map((r) => ({ kind: r.kind, id: r.id })),
      approve
    })
  );
  const run = (list: AdminRow[], approve: boolean, clear?: () => void) =>
    decide.mutate(
      { list, approve },
      {
        onSuccess: (result) => {
          toast.success(heldSteps(result) ? t('settings.policy.heldToast') : t('common.updated'));
          clear?.();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  const decisionButtons = (r: AdminRow) => {
    if (r.status !== 'pending') return null;
    const reason = canDecide(r)
      ? undefined
      : raisedByMe(r, user.id)
        ? t('finance.blocked.ownRequestHint')
        : t('approvals.ops.notYours');
    return (
      <>
        <Button size="xs" variant="primary" icon={<CheckIcon />} disabledReason={reason} onClick={() => run([r], true)}>
          {t('approvals.approve')}
        </Button>
        <Button size="xs" variant="ghost" icon={<XIcon />} disabledReason={reason} onClick={() => run([r], false)}>
          {t('approvals.reject')}
        </Button>
      </>
    );
  };

  const columns = useMemo<ColumnDef<AdminRow>[]>(
    () => [
      k.label(
        'kind',
        t('approvals.ops.kind'),
        (r) => r.kind,
        (r) => t(`approvals.admin.${r.kind}`)
      ),
      k.code(t('approvals.ops.code'), (r) => r.code),
      k.text('value', t('approvals.admin.value'), (r) =>
        r.kind === 'leave' ? t('common.daysValue', { n: r.value }) : f.money(Math.round(r.value))
      ),
      k.date('date', t('approvals.col.requested'), (r) => r.date),
      k.status('status', t('approvals.col.status'), (r) => r.status),
      {
        id: 'chain',
        header: t('settings.policy.inboxColumn'),
        enableSorting: false,
        meta: { label: t('settings.policy.inboxColumn') },
        cell: ({ row }) => <ChainSummary chain={chains[row.original.kind][row.original.id]} />
      },
      k.actions(decisionButtons)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, f, canDecide, user.id, chains.petty, chains.payment, chains.invoice]
  );

  const sourcePage: Record<AdminRow['kind'], { nav: string; path: string }> = {
    leave: { nav: 'leave', path: '/hr/leave' },
    petty: { nav: 'petty-cash', path: '/finance/petty-cash' },
    payment: { nav: 'payments', path: '/finance/payments' },
    invoice: { nav: 'invoices', path: '/finance/invoices' }
  };
  const valueOf = (r: AdminRow) =>
    r.kind === 'leave' ? t('common.daysValue', { n: r.value }) : f.money(Math.round(r.value));

  return (
    <>
      <DataTable<AdminRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.key}
        isLoading={leave.isLoading || petty.isLoading || pays.isLoading || invs.isLoading}
        isError={leave.isError || petty.isError || pays.isError || invs.isError}
        onRetry={() => {
          void leave.refetch();
          void petty.refetch();
          void pays.refetch();
          void invs.refetch();
        }}
        exportName="admin-approvals"
        exportTitle={t('approvals.title')}
        searchPlaceholder={t('approvals.search')}
        initialSorting={[{ id: 'status', desc: false }]}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'kind',
            label: t('approvals.ops.kind'),
            options: (['leave', 'petty', 'payment', 'invoice'] as const).map((v) => ({
              value: v,
              label: t(`approvals.admin.${v}`)
            }))
          },
          {
            columnId: 'status',
            label: t('approvals.col.status'),
            options: ['pending', 'approved', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        bulkActions={(selected, clear) => {
          const mine = selected.filter((r) => r.status === 'pending' && canDecide(r));
          return (
            <Button
              size="xs"
              icon={<CheckIcon />}
              disabledReason={mine.length === 0 ? t('crmForms.approvals.noneMine') : undefined}
              onClick={() => run(mine, true, clear)}
            >
              {t('approvals.approve')}
            </Button>
          );
        }}
        emptyState={
          <EmptyState icon={InboxIcon} title={t('approvals.emptyTitle')} description={t('approvals.admin.emptyBody')} />
        }
      />
      {details.record && (
        <RecordDetails
          open
          size="md"
          onClose={details.close}
          title={`${details.record.code} · ${t(`approvals.admin.${details.record.kind}`)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('approvals.admin.value'), value: valueOf(details.record) },
            { label: t('approvals.col.requested'), value: f.date(details.record.date) },
            ...(details.record.employeeId
              ? [{ label: t('recSales.employeeField'), value: f.l(employeeById(details.record.employeeId)?.name) }]
              : [])
          ]}
          links={recordLinks([
            {
              nav: sourcePage[details.record.kind].nav,
              label: `${t(`approvals.admin.${details.record.kind}`)} ${details.record.code}`,
              to: `${sourcePage[details.record.kind].path}?open=${details.record.id}`
            }
          ])}
          actions={decisionButtons(details.record)}
        />
      )}
    </>
  );
}
