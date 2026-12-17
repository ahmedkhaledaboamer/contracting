import { useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { errorText } from '../../../lib/api/errorText';
import type { ColumnDef } from '../../../lib/table';
import { CheckIcon, InboxIcon, XIcon } from 'lucide-react';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { usePurchaseOrders, usePurchaseRequests } from '../../operations/api';

import { opsRows, useCanDecide, type OpsRow } from '../opsRows';
import { useCommand } from '../../../lib/api/useCommand';
import { procurementRepository } from '../../../features/procurement/repository';
import { useProjectCode } from '../../../hooks/useLookups';
import { ChainSummary } from '../../security/components/ChainSteps';
import { heldSteps, useRecordChains } from '../../security/chainHooks';

/** Where each kind of request opens its details. */
const pageOf = {
  pr: '/procurement/requests',
  po: '/procurement/orders',
  material: '/procurement/material-approval'
} as const;

export function OperationsApprovals() {
  const codeOf = useProjectCode();
  const { t } = useTranslation();
  const k = useColumnKit<OpsRow>();
  const canDecide = useCanDecide();
  const navigate = useNavigate();
  const prs = usePurchaseRequests();
  const pos = usePurchaseOrders();
  const rows = useMemo(() => opsRows(prs.data ?? [], pos.data ?? []), [prs.data, pos.data]);
  // ROL-06: the approval chain of each pending request and order (the step waiting and those after it).
  const pendingOf = (kind: OpsRow['kind']) =>
    rows.filter((r) => r.kind === kind && r.status === 'pending').map((r) => r.id);
  const prChains = useRecordChains('purchaseRequest', pendingOf('pr'), prs.dataUpdatedAt);
  const poChains = useRecordChains('purchaseOrder', pendingOf('po'), pos.dataUpdatedAt);
  const decide = useCommand(
    procurementRepository.decideOperations,
    ({ list, approve }: { list: OpsRow[]; approve: boolean }) => ({
      items: list.map((r) => ({ kind: r.kind, id: r.id })),
      approve
    })
  );
  const run = (list: OpsRow[], approve: boolean, clear?: () => void) =>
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

  const columns = useMemo<ColumnDef<OpsRow>[]>(
    () => [
      k.label(
        'kind',
        t('approvals.ops.kind'),
        (r) => r.kind,
        (r) => t(`approvals.ops.${r.kind}`)
      ),
      k.code(t('approvals.ops.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.money('value', t('approvals.col.net'), (r) => r.value),
      k.date('date', t('approvals.col.requested'), (r) => r.date),
      k.status('status', t('approvals.col.status'), (r) => r.status),
      {
        id: 'chain',
        header: t('settings.policy.inboxColumn'),
        enableSorting: false,
        meta: { label: t('settings.policy.inboxColumn') },
        cell: ({ row }) => (
          <ChainSummary
            chain={
              (row.original.kind === 'pr' ? prChains : row.original.kind === 'po' ? poChains : {})[row.original.id]
            }
          />
        )
      },
      k.actions((r) => {
        if (r.status !== 'pending') return null;
        const reason = canDecide(r.kind) ? undefined : t('approvals.ops.notYours');
        return (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={reason}
              onClick={() => run([r], true)}
            >
              {t('approvals.approve')}
            </Button>
            <Button size="xs" variant="ghost" icon={<XIcon />} disabledReason={reason} onClick={() => run([r], false)}>
              {t('approvals.reject')}
            </Button>
          </>
        );
      })
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, canDecide, codeOf, prChains, poChains]
  );

  return (
    <DataTable<OpsRow>
      data={rows}
      columns={columns}
      getRowId={(r) => r.key}
      isLoading={prs.isLoading || pos.isLoading}
      isError={prs.isError || pos.isError}
      onRetry={() => {
        void prs.refetch();
        void pos.refetch();
      }}
      exportName="operations-approvals"
      exportTitle={t('approvals.title')}
      searchPlaceholder={t('approvals.search')}
      initialSorting={[{ id: 'status', desc: false }]}
      initialFilters={[{ id: 'status', value: 'pending' }]}
      onRowClick={(r) => void navigate({ href: `${pageOf[r.kind]}?open=${r.id}` })}
      filters={[
        {
          columnId: 'kind',
          label: t('approvals.ops.kind'),
          options: (['pr', 'po', 'material'] as const).map((v) => ({ value: v, label: t(`approvals.ops.${v}`) }))
        },
        {
          columnId: 'status',
          label: t('approvals.col.status'),
          options: ['pending', 'approved', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
        }
      ]}
      bulkActions={(selected, clear) => {
        const mine = selected.filter((r) => r.status === 'pending' && canDecide(r.kind));
        return (
          <Button size="xs" icon={<CheckIcon />} disabled={mine.length === 0} onClick={() => run(mine, true, clear)}>
            {t('approvals.approve')}
          </Button>
        );
      }}
      emptyState={
        <EmptyState icon={InboxIcon} title={t('approvals.emptyTitle')} description={t('approvals.ops.emptyBody')} />
      }
    />
  );
}
