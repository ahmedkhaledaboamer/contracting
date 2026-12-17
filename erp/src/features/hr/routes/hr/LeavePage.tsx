import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { BanIcon, CheckIcon, XIcon, PlusIcon, PlaneIcon } from 'lucide-react';
import { Tooltip } from '../../../../components/ui/Tooltip';
import type { LeaveRequest } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { useLeave } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useProfileOf, useEmployeeList } from '../../../../hooks/useLookups';
import { leaveRequestSchema } from '../../schemas';
import { LeaveCancelDialog } from '../../components/LeaveCancelDialog';
import { leaveCancelBlocker } from '../../leaveCancel';
import { useLeaveTypes } from '../../timeUi';
import { errorText } from '../../../../lib/api/errorText';
import { leaveBlocker, leaveChain } from '../../complianceEngine';
import { mayCall } from '../../../../lib/accessPolicy';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseLeaveSearch, isNamedRecord } from '../../../../lib/drilldownSearch';
import { FilterChips } from '../../../../components/ui/FilterChips';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useOpenNamed } from '../../../../hooks/useOpenNamed';
import { LeaveDecisionDialog } from '../../components/HrForms';
import { byId, byCode, namedLeave, DAY, employeeLink } from './shared';

export function LeavePage() {
  const profileOf = useProfileOf();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  // Leave types from HR › Attendance & Leave Rules; switched-off types are not offered on new requests.
  const { all: leaveTypes, options: leaveTypeOptions, nameOf: typeName } = useLeaveTypes();
  const { can, role, user } = usePermission();
  const k = useColumnKit<LeaveRequest>();
  const { data, isLoading, isError, refetch } = useLeave();
  const add = useCommand(hrRepository.requestLeave);
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState<{ request: LeaveRequest; approve: boolean } | null>(null);
  const [cancelling, setCancelling] = useState<LeaveRequest | null>(null);
  // A notification link shows the one request it is about; the chip lifts the filter.
  const drill = useDrilldownSearch(parseLeaveSearch);
  const rows = (data ?? []).filter((r) => isNamedRecord(r, drill.search.request));
  // `?open=<id>` (or an older `?request=<code>` link) opens the request's details.
  const { record: viewing, open, close } = useOpenRecord(data, byId, { keys: byCode });
  useOpenNamed(data, drill.search.request, namedLeave, open);
  // Staff request leave for themselves; HR may enter a request for anyone (the API checks the same).
  const isHr = role === 'hrManager';
  const requesters = isHr ? employees : employees.filter((e) => e.id === user.id);
  const canRequest = mayCall(role, 'hr', 'requestLeave', false) && requesters.length > 0;
  // Quick New › Request leave.
  usePendingForm('leave', () => (canRequest ? setAdding(true) : toast.error(t('common.noPermission'))));
  const nameOf = (id: string) => f.l(employees.find((e) => e.id === id)?.name) || id;
  const lastNote = (r: LeaveRequest) => [...(r.decisions ?? [])].reverse().find((d) => d.note)?.note ?? r.reason ?? '';
  /** Why this person cannot decide the request's current step; undefined when they can. */
  const decideBlocker = (request: LeaveRequest) => {
    const key = leaveBlocker(
      request,
      { id: user.id, role },
      leaveChain(request.employeeId, profileOf(request.employeeId)?.managerId)
    );
    return key ? t(key) : undefined;
  };

  const columns = useMemo<ColumnDef<LeaveRequest>[]>(
    () => [
      k.code(t('hr.leave.code'), (r) => r.code),
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.label(
        'type',
        t('hr.leave.type'),
        (r) => r.type,
        (r) => typeName(r.type)
      ),
      // One period column (from – to) keeps the table narrow enough for its actions; it sorts by the start.
      {
        id: 'from',
        accessorFn: (r) => new Date(r.from).getTime(),
        header: t('hr.leave.period'),
        meta: {
          label: t('hr.leave.period'),
          exportValue: (r) => `${r.from.slice(0, 10)} – ${r.to.slice(0, 10)}`
        },
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-fg-muted">
            {f.date(row.original.from, 'short')} – {f.date(row.original.to)}
          </span>
        )
      },
      k.number('days', t('hr.leave.days'), (r) => r.days),
      k.number('balance', t('hr.leave.balance'), (r) => profileOf(r.employeeId)?.balances[r.type] ?? 0),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.label(
        'stage',
        t('hr.leave.stage'),
        (r) => r.approvalStage ?? 'departmentManager',
        (r) => t(`hr.leave.stages.${r.approvalStage ?? 'departmentManager'}`)
      ),
      k.text('note', t('hr.leave.comments'), lastNote, true),
      k.actions((r) => {
        // The requester (or HR) may withdraw a pending request, or approved leave that has not started.
        const cancelButton =
          (r.employeeId === user.id || isHr) && r.status !== 'rejected' && r.status !== 'cancelled' ? (
            <Tooltip content={t('hr.leave.cancel.action')}>
              <Button
                size="xs"
                variant="ghost"
                icon={<BanIcon />}
                aria-label={t('hr.leave.cancel.action')}
                disabledReason={leaveCancelBlocker(r) ? t('hr.leave.cancel.notCancellable') : undefined}
                onClick={() => setCancelling(r)}
              />
            </Tooltip>
          ) : null;
        return r.status !== 'pending' ? (
          cancelButton
        ) : (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={decideBlocker(r)}
              onClick={() => setDeciding({ request: r, approve: true })}
            >
              {t('approvals.approve')}
            </Button>
            {/* Reject and cancel as icons (named for screen readers and in a tooltip) so the row fits. */}
            <Tooltip content={t('approvals.reject')}>
              <Button
                size="xs"
                variant="ghost"
                icon={<XIcon />}
                aria-label={t('approvals.reject')}
                disabledReason={decideBlocker(r)}
                onClick={() => setDeciding({ request: r, approve: false })}
              />
            </Tooltip>
            {cancelButton}
          </>
        );
      })
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, profileOf, role, user.id, typeName]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.leave.title')}
        description={t('hr.leave.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={canRequest ? undefined : t('common.noPermission')}
          >
            {t('hr.leave.new')}
          </Button>
        }
      />
      <FilterChips
        chips={drill.search.request ? [{ key: 'request', label: t('drill.record'), value: drill.search.request }] : []}
        onRemove={() => drill.remove('request')}
        onClear={drill.clear}
      />

      <DataTable<LeaveRequest>
        // Comments are usually empty and show in the request's details: hidden at first so the actions fit.
        initialHidden={['note']}
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        importEntity="leaveBalances"
        exportName="leave"
        exportTitle={t('hr.leave.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        onRowClick={open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['pending', 'approved', 'rejected', 'cancelled'].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          },
          {
            columnId: 'type',
            label: t('hr.leave.type'),
            options: leaveTypes
          }
        ]}
        emptyState={<EmptyState icon={PlaneIcon} title={t('hr.leave.emptyTitle')} />}
      />

      <FormDialog
        key={adding ? 'leave-open' : 'leave-closed'}
        schema={leaveRequestSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.leave.new')}
        description={isHr ? undefined : t('hr.leave.selfOnly')}
        submitLabel={t('hr.leave.submit')}
        busy={add.isPending}
        initial={{
          employeeId: isHr ? '' : user.id,
          type: 'annual',
          days: '1',
          from: new Date().toISOString().slice(0, 10)
        }}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: requesters.map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          {
            name: 'type',
            label: t('hr.leave.type'),
            type: 'select',
            required: true,
            options: leaveTypeOptions
          },
          {
            name: 'days',
            label: t('hr.leave.days'),
            type: 'quantity',
            required: true,
            hint: isHr
              ? undefined
              : t('hr.leave.balanceHint', { annual: f.number(profileOf(user.id)?.balances.annual ?? 0) })
          },
          { name: 'from', label: t('hr.leave.from'), type: 'date', required: true },
          { name: 'reason', label: t('hr.leave.reason'), type: 'textarea', full: true }
        ]}
        onSubmit={(v) => {
          const from = new Date(v.from).toISOString();
          add.mutate(
            {
              employeeId: v.employeeId,
              type: v.type,
              days: v.days,
              from,
              to: new Date(new Date(from).getTime() + (v.days - 1) * DAY).toISOString(),
              reason: v.reason || undefined
            },
            {
              onSuccess: () => {
                toast.success(t('hr.leave.sent'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      />
      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${viewing.code} · ${nameOf(viewing.employeeId)}` : ''}
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hr.col.employee'), value: nameOf(viewing.employeeId) },
                { label: t('hr.leave.type'), value: typeName(viewing.type) },
                { label: t('hr.leave.from'), value: f.date(viewing.from) },
                { label: t('hr.leave.to'), value: f.date(viewing.to) },
                { label: t('hr.leave.days'), value: f.number(viewing.days) },
                {
                  label: t('hr.leave.balance'),
                  value: f.number(profileOf(viewing.employeeId)?.balances[viewing.type] ?? 0)
                },
                {
                  label: t('hr.leave.stage'),
                  value: t(`hr.leave.stages.${viewing.approvalStage ?? 'departmentManager'}`)
                },
                ...(viewing.cancellation
                  ? [
                      {
                        label: t('status.cancelled'),
                        value: [
                          t('hr.details.byOn', {
                            name: nameOf(viewing.cancellation.by),
                            date: f.date(viewing.cancellation.at)
                          }),
                          viewing.cancellation.reason
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      }
                    ]
                  : []),
                { label: t('hr.leave.reason'), value: viewing.reason, full: true }
              ]
            : []
        }
        links={viewing ? [employeeLink(viewing.employeeId, nameOf(viewing.employeeId))] : []}
        actions={
          viewing && (
            <>
              {(viewing.employeeId === user.id || isHr) &&
                viewing.status !== 'rejected' &&
                viewing.status !== 'cancelled' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<BanIcon />}
                    disabledReason={leaveCancelBlocker(viewing) ? t('hr.leave.cancel.notCancellable') : undefined}
                    onClick={() => {
                      setCancelling(viewing);
                      close();
                    }}
                  >
                    {t('hr.leave.cancel.action')}
                  </Button>
                )}
              {viewing.status === 'pending' && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<XIcon />}
                    disabledReason={decideBlocker(viewing)}
                    onClick={() => {
                      setDeciding({ request: viewing, approve: false });
                      close();
                    }}
                  >
                    {t('approvals.reject')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<CheckIcon />}
                    disabledReason={decideBlocker(viewing)}
                    onClick={() => {
                      setDeciding({ request: viewing, approve: true });
                      close();
                    }}
                  >
                    {t('approvals.approve')}
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {viewing && (
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('hr.details.decisions')}</h3>
            {viewing.decisions?.length ? (
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {viewing.decisions.map((d) => (
                  <li
                    key={`${d.stage}-${d.at}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <span>
                      {t(`hr.leave.stages.${d.stage}`)} · {d.approve ? t('status.approved') : t('status.rejected')}
                      {d.note ? ` · ${d.note}` : ''}
                    </span>
                    <span className="text-xs text-fg-subtle">
                      {t('hr.details.byOn', { name: nameOf(d.by), date: f.date(d.at) })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-fg-subtle">{t('hr.details.noDecisions')}</p>
            )}
          </section>
        )}
      </RecordDetails>
      <LeaveDecisionDialog decision={deciding} onClose={() => setDeciding(null)} />
      <LeaveCancelDialog request={cancelling} onClose={() => setCancelling(null)} />
    </div>
  );
}
