import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/api/errorText';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { CheckIcon, InboxIcon, XIcon } from 'lucide-react';
import type { ApprovalRequest, Quotation } from '../../../types/records';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { isQuotationMaker } from '../../../utils/makerChecker';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useApprovals, useQuotations } from '../../handoff/api';
import { QuotationDialog } from '../../sales/components/QuotationDialog';
import { OperationsApprovals } from '../../procurement/components/OperationsApprovals';
import { AdminApprovals } from '../components/AdminApprovals';
import { TeamApprovals } from '../components/TeamApprovals';
import { mayCall } from '../../../lib/accessPolicy';
import { DelegationsPanel } from '../../security/components/DelegationsPanel';
import { DelegatedPendingCard } from '../../security/components/DelegatedPendingCard';
import { SensitiveChangesPanel } from '../../security/components/SensitiveChangesPanel';
import { useAppSelector } from '../../../store';
import type { DelegationArea } from '../../../lib/accessRules';
import { Tabs } from '../../../components/ui/Tabs';
import { useCommand } from '../../../lib/api/useCommand';
import { salesRepository } from '../../../features/sales/repository';
import { rejectQuotationSchema } from '../schemas';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { parseApprovalsSearch, type ApprovalTab } from '../../../lib/drilldownSearch';
import { FilterChips } from '../../../components/ui/FilterChips';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { ChainSummary } from '../../security/components/ChainSteps';
import { heldSteps, useRecordChains } from '../../security/chainHooks';

type Row = ApprovalRequest & { quotation: Quotation };

const approvalId = (r: Row) => r.id;
const approvalKeys = (r: Row) => [r.quotation.code, r.quotation.id];

export function ApprovalsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, canSeeCost, role, user } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Row>();
  const approvals = useApprovals();
  const quotes = useQuotations();
  const [rejecting, setRejecting] = useState<Row | null>(null);
  // A notification link opens a tab, or one quotation's approvals with the quotation itself.
  const drill = useDrilldownSearch(parseApprovalsSearch);
  const linkedCode = drill.search.quotation;
  // Acting for someone else: only the approvals they delegated.
  const areas = useAppSelector((s) => s.auth.acting?.delegation?.areas);
  const has = (...wanted: DelegationArea[]) => !areas || wanted.some((a) => areas.includes(a));
  const showQuotes =
    (can('sales', 'view') || can('finance', 'approve') || can('management', 'approve')) && has('quotations');
  const showOps =
    (can('procurement', 'view') || can('technical', 'view') || can('management', 'approve')) && has('purchasing');
  const showAdmin =
    (can('finance', 'view') || can('hr', 'view') || can('management', 'approve')) && has('payments', 'invoices');
  // Project teams: the Technical Manager decides; the PM and management follow the status.
  const showTeam = !areas && (role === 'technicalManager' || can('projects', 'edit'));
  const tabs = [
    ...(showQuotes ? [{ id: 'quotes' as const, label: t('approvals.tabQuotes') }] : []),
    ...(showOps ? [{ id: 'ops' as const, label: t('approvals.tabOps') }] : []),
    ...(showAdmin ? [{ id: 'admin' as const, label: t('approvals.tabAdmin') }] : []),
    ...(showTeam ? [{ id: 'team' as const, label: t('approvals.tabTeam') }] : []),
    ...(areas ? [] : [{ id: 'delegations' as const, label: t('approvals.tabDelegations') }]),
    // S-5, S-6, ROL-01: bank details, TRN, legal name and sensitive roles waiting for a second person.
    ...(!areas && mayCall(role, 'security', 'listSensitiveChanges', true)
      ? [{ id: 'changes' as const, label: t('approvals.tabChanges') }]
      : [])
  ];

  const [picked, setTab] = useState<ApprovalTab>(
    drill.search.tab ?? (linkedCode ? 'quotes' : (tabs[0]?.id ?? 'quotes'))
  );
  const tab = tabs.some((x) => x.id === picked) ? picked : (tabs[0]?.id ?? 'quotes');
  const approve = useCommand(salesRepository.approveQuotations, (ids: string[]) => ({ ids }));
  const reviewSchedule = useCommand(salesRepository.reviewPaymentSchedule);
  const reject = useCommand(salesRepository.rejectQuotation, ({ id, comment }: { id: string; comment: string }) => ({
    id,
    comment
  }));
  const canApprove = can('management', 'approve') || can('finance', 'approve');
  /** Maker-checker: the owner and whoever priced or sent it never approve it, even as GM / CEO. */
  const ownQuote = (row: Row) => isQuotationMaker(row.quotation, user.id);
  const canDecide = (row: Row) =>
    !ownQuote(row) && (row.stage === 'accounts' ? role === 'accountant' : role === 'gm' || role === 'ceo');
  const decideReason = (row: Row) =>
    canDecide(row) ? undefined : ownQuote(row) ? t('quotes.blocked.ownQuote') : t('common.noPermission');

  const rows = useMemo<Row[]>(
    () =>
      (approvals.data ?? []).flatMap((a) => {
        const quotation = quotes.data?.find((q) => q.id === a.quotationId);
        const named = !linkedCode || quotation?.code === linkedCode || quotation?.id === linkedCode;
        return quotation && named && inScope(quotation) ? [{ ...a, quotation }] : [];
      }),
    [approvals.data, quotes.data, inScope, linkedCode]
  );
  const linked = linkedCode
    ? quotes.data?.find((q) => (q.code === linkedCode || q.id === linkedCode) && inScope(q))
    : undefined;
  /** The linked quotation opens once; closing it keeps the filtered list. */
  const [linkClosed, setLinkClosed] = useState(false);
  // Only the quotations tab reads `?open=`: the other tabs open their own rows with it.
  const details = useOpenRecord(tab === 'quotes' && approvals.data && quotes.data ? rows : undefined, approvalId, {
    keys: approvalKeys
  });
  const shown = details.record?.quotation ?? (linkClosed ? null : (linked ?? null));
  /** The pending approval of the quotation shown, so it can be decided from its details. */
  const shownRow =
    details.record ?? (shown ? rows.find((r) => r.quotationId === shown.id && r.status === 'pending') : undefined);
  const pending = rows.filter((r) => r.status === 'pending');
  // ROL-06: the approval chain of each quotation waiting for the GM's step.
  const chains = useRecordChains(
    'quotation',
    pending.filter((r) => r.stage === 'gm').map((r) => r.quotationId),
    approvals.dataUpdatedAt
  );

  const runApprove = (list: Row[], clear?: () => void) => {
    const open = list.filter((r) => r.status === 'pending');
    if (open.length === 0) return;
    // mutateAsync, not mutate: each click keeps its own result even when another approval starts meanwhile.
    const accounts = open.filter((row) => row.stage === 'accounts' && canDecide(row));
    const gm = open.filter((row) => row.stage === 'gm' && canDecide(row));
    Promise.all([
      ...accounts.map((row) => reviewSchedule.mutateAsync({ id: row.quotationId, approve: true })),
      ...(gm.length ? [approve.mutateAsync(gm.map((row) => row.quotationId))] : [])
    ]).then(
      (results) => {
        if (results.some((r) => heldSteps(r) > 0)) toast.success(t('settings.policy.heldToast'));
        else toast.success(t('approvals.approvedToast', { code: open[0].quotation.code }));
        clear?.();
      },
      (error) => toast.error(errorText(t, error))
    );
  };
  /** Only the rows being approved show a spinner, not every Approve button on the page. */
  const isApproving = (quotationId: string) =>
    approve.pendingInputs.some((ids) => ids.includes(quotationId)) ||
    reviewSchedule.pendingInputs.some((input) => input.id === quotationId);

  const rowActions = (r: Row) =>
    r.status !== 'pending' ? null : (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          loading={isApproving(r.quotationId)}
          disabledReason={decideReason(r)}
          onClick={() => runApprove([r])}
        >
          {t('approvals.approve')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          icon={<XIcon />}
          disabled={isApproving(r.quotationId)}
          disabledReason={decideReason(r)}
          onClick={() => setRejecting(r)}
        >
          {t('approvals.reject')}
        </Button>
      </>
    );

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      k.code(t('approvals.col.code'), (r) => r.code),
      k.code(t('approvals.col.quotation'), (r) => r.quotation.code, 'quotation'),
      k.text('stage', t('approvals.col.stage'), (r) => t(`approvals.stage.${r.stage}`)),
      k.client(t('approvals.col.client'), (r) => r.quotation.clientId),
      k.clientPhone((r) => r.quotation.clientId),
      k.money('net', t('approvals.col.net'), (r) => r.quotation.net),
      {
        id: 'discount',
        accessorFn: (r) => r.quotation.discount,
        header: t('approvals.col.discount'),
        meta: { label: t('approvals.col.discount'), align: 'end' },
        cell: ({ getValue }) => {
          const v = getValue<number>();
          return v > 10 ? (
            <Badge tone="warning">{f.percent(v)}</Badge>
          ) : (
            <span className="text-fg-muted">{f.percent(v)}</span>
          );
        }
      },
      ...(canSeeCost
        ? [
            k.percent('margin', t('approvals.col.margin'), (r) =>
              r.quotation.net > 0 ? ((r.quotation.net - r.quotation.cost) / r.quotation.net) * 100 : 0
            )
          ]
        : []),
      k.employee('requester', t('approvals.col.requester'), (r) => r.requestedBy),
      k.date('requested', t('approvals.col.requested'), (r) => r.requestedAt),
      k.status('status', t('approvals.col.status'), (r) => r.status),
      {
        id: 'chain',
        header: t('settings.policy.inboxColumn'),
        enableSorting: false,
        meta: { label: t('settings.policy.inboxColumn') },
        cell: ({ row }) =>
          row.original.status === 'pending' && row.original.stage === 'gm' ? (
            <ChainSummary chain={chains[row.original.quotationId]} />
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canSeeCost, approve.pendingInputs, reviewSchedule.pendingInputs, role, chains]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('approvals.title')}
        description={
          tab !== 'quotes'
            ? t(`approvals.subtitleTab.${tab}`)
            : canApprove
              ? t('approvals.subtitle')
              : t('approvals.subtitleView')
        }
      />
      {areas && <DelegatedPendingCard />}
      {tabs.length > 1 && <Tabs<ApprovalTab> value={tab} onChange={setTab} tabs={tabs} />}
      <FilterChips
        chips={linkedCode ? [{ key: 'quotation', label: t('drill.record'), value: linked?.code ?? linkedCode }] : []}
        onRemove={() => drill.remove('quotation')}
        onClear={drill.clear}
      />
      {tab === 'ops' ? (
        <OperationsApprovals />
      ) : tab === 'changes' ? (
        <SensitiveChangesPanel />
      ) : tab === 'delegations' || (areas && tabs.length === 0) ? (
        <DelegationsPanel />
      ) : tab === 'team' ? (
        <TeamApprovals />
      ) : tab === 'admin' ? (
        <AdminApprovals />
      ) : (
        <>
          <StatTiles
            isLoading={approvals.isLoading}
            tiles={[
              { label: t('status.pending'), value: f.number(pending.length) },
              {
                label: t('approvals.overLimit'),
                value: f.number(pending.filter((r) => r.quotation.discount > 10).length),
                sub: t('approvals.overLimitSub')
              },
              { label: t('status.approved'), value: f.number(rows.filter((r) => r.status === 'approved').length) },
              { label: t('status.rejected'), value: f.number(rows.filter((r) => r.status === 'rejected').length) }
            ]}
          />

          <DataTable<Row>
            data={rows}
            columns={columns}
            getRowId={(r) => r.id}
            isLoading={approvals.isLoading || quotes.isLoading}
            isError={approvals.isError || quotes.isError}
            onRetry={() => {
              void approvals.refetch();
              void quotes.refetch();
            }}
            pinned={['code']}
            exportName="approvals"
            exportTitle={t('approvals.title')}
            canExport={can('sales', 'export') || canApprove}
            searchPlaceholder={t('approvals.search')}
            onRowClick={details.open}
            // Opens on what still needs a decision; the chip clears it to see the history.
            initialFilters={[{ id: 'status', value: 'pending' }]}
            filters={[
              {
                columnId: 'status',
                label: t('approvals.col.status'),
                options: ['pending', 'approved', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
              }
            ]}
            bulkActions={(selected, clear) => (
              <Button
                size="xs"
                icon={<CheckIcon />}
                loading={selected.some((r) => isApproving(r.quotationId))}
                disabledReason={selected.every(canDecide) ? undefined : t('common.noPermission')}
                onClick={() => runApprove(selected, clear)}
              >
                {t('approvals.approve')}
              </Button>
            )}
            emptyState={
              <EmptyState icon={InboxIcon} title={t('approvals.emptyTitle')} description={t('approvals.emptyBody')} />
            }
          />
        </>
      )}
      <QuotationDialog
        quotation={shown}
        onClose={() => {
          details.close();
          setLinkClosed(true);
        }}
        actions={shownRow && shownRow.status === 'pending' ? rowActions(shownRow) : undefined}
      />
      <FormDialog
        schema={rejectQuotationSchema}
        serverError={reject.error ?? reviewSchedule.error}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('approvals.rejectTitle')}
        description={rejecting?.quotation.code}
        submitLabel={t('approvals.reject')}
        busy={reject.isPending || reviewSchedule.isPending}
        fields={[{ name: 'comment', label: t('approvals.comment'), type: 'textarea', required: true }]}
        onSubmit={({ comment }) => {
          if (!rejecting) return;
          const options = {
            onSuccess: () => {
              toast.success(t('approvals.rejectedToast'));
              setRejecting(null);
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (rejecting.stage === 'accounts') {
            reviewSchedule.mutate({ id: rejecting.quotationId, approve: false, comment }, options);
          } else {
            reject.mutate({ id: rejecting.quotationId, comment }, options);
          }
        }}
      />
    </div>
  );
}
