import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { CheckIcon, PlusIcon, Undo2Icon, UserCheckIcon, XIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeList, useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { AREA_ACCESS, DELEGATION_AREAS, type DelegationArea } from '../../../lib/accessRules';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { choice, choices, date, minText } from '../../../lib/validation';
import { delegationKeys, securityRepository, type Delegation } from '../repository';

const schema = z.object({
  delegateId: choice(),
  areas: choices<DelegationArea>(),
  startsAt: date(),
  endsAt: date(),
  maxAmount: z.string().trim(),
  includePending: choice<'yes' | 'no'>(),
  reason: minText(3)
});

const TONE = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  revoked: 'neutral',
  ended: 'neutral'
} as const;
type State = keyof typeof TONE;

/** ROL-04: the approvals lent to a colleague for a while — asked for, approved by the CEO or GM, and revoked. */
export function DelegationsPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employees = useEmployeeList();
  const nameOf = useEmployeeName();
  const k = useColumnKit<Delegation>();
  const list = useQuery({
    queryKey: delegationKeys.all,
    queryFn: ({ signal }) => securityRepository.listDelegations(undefined, signal)
  });
  const create = useCommand(securityRepository.createDelegation);
  const decide = useCommand(securityRepository.decideDelegation);
  const revoke = useCommand(securityRepository.revokeDelegation);
  const [creating, setCreating] = useState(false);
  const [rejecting, setRejecting] = useState<Delegation | null>(null);
  const [revoking, setRevoking] = useState<Delegation | null>(null);
  const canCreate = mayCall(role, 'security', 'createDelegation', false);
  const canDecide = mayCall(role, 'security', 'decideDelegation', false);
  const seesAll = canDecide || role === 'systemAdmin';
  // Only the areas this role has something to decide in.
  const areas = DELEGATION_AREAS.filter((a) =>
    AREA_ACCESS[a].decide.some((name) => {
      const [domain, operation] = name.split('.');
      return name !== 'workspace.decideAdmin' && mayCall(role, domain, operation, false);
    })
  );
  const areaNames = (d: Delegation) => d.areas.map((a) => t(`security.delegation.area.${a}`)).join(', ');
  const onError = (error: unknown) => toast.error(errorText(t, error));

  const [now] = useState(() => new Date().toISOString());
  /** ROL-04: "decided by X on behalf of Y", newest first, across the delegations shown. */
  const decisions = useMemo(
    () => (list.data ?? []).flatMap((d) => d.decisions ?? []).sort((a, b) => b.at.localeCompare(a.at)),
    [list.data]
  );
  const stateOf = (d: Delegation): State => (d.status === 'approved' && d.endsAt <= now ? 'ended' : d.status);

  const actions = (d: Delegation) => {
    const own = d.grantorId === user.id || d.delegateId === user.id;
    const state = stateOf(d);
    return (
      <>
        {state === 'pending' && canDecide && (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              loading={decide.isPending}
              disabledReason={own ? t('security.delegation.err.own') : undefined}
              onClick={() =>
                decide.mutate(
                  { id: d.id, approve: true },
                  { onSuccess: () => toast.success(t('security.delegation.approvedToast')), onError }
                )
              }
            >
              {t('approvals.approve')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={own ? t('security.delegation.err.own') : undefined}
              onClick={() => setRejecting(d)}
            >
              {t('approvals.reject')}
            </Button>
          </>
        )}
        {(state === 'pending' || state === 'approved') && (d.grantorId === user.id || seesAll) && (
          <Button size="xs" variant="ghost" icon={<Undo2Icon />} onClick={() => setRevoking(d)}>
            {t('security.delegation.revoke')}
          </Button>
        )}
      </>
    );
  };

  const columns = useMemo<ColumnDef<Delegation>[]>(
    () => [
      k.employee('grantor', t('security.delegation.grantor'), (d) => d.grantorId),
      k.employee('delegate', t('security.delegation.delegate'), (d) => d.delegateId),
      k.text('areas', t('security.delegation.areas'), areaNames),
      k.date('start', t('security.delegation.start'), (d) => d.startsAt),
      k.date('end', t('security.delegation.end'), (d) => d.endsAt),
      k.text('max', t('security.delegation.max'), (d) => (d.maxAmount === undefined ? '—' : f.money(d.maxAmount))),
      k.text('includePending', t('security.delegation.includePending'), (d) =>
        t(d.includePending ? 'security.delegation.yes' : 'security.delegation.no')
      ),
      k.text('reason', t('security.delegation.reason'), (d) => (d.note ? `${d.reason} · ${d.note}` : d.reason)),
      {
        id: 'status',
        accessorFn: (d) => stateOf(d),
        header: t('security.delegation.status'),
        meta: {
          label: t('security.delegation.status'),
          exportValue: (d) => t(`security.delegation.state.${stateOf(d)}`)
        },
        cell: ({ row }) => (
          <Badge tone={TONE[stateOf(row.original)]} dot>
            {t(`security.delegation.state.${stateOf(row.original)}`)}
          </Badge>
        )
      },
      k.actions(actions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions read the latest dialogs state
    [k, t, f, role, user.id, decide.isPending]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-fg-muted">{t('security.delegation.intro')}</p>
        {canCreate && (
          <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setCreating(true)}>
            {t('security.delegation.new')}
          </Button>
        )}
      </div>
      <DataTable<Delegation>
        data={list.data ?? []}
        columns={columns}
        getRowId={(d) => d.id}
        isLoading={list.isLoading}
        isError={list.isError}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState icon={UserCheckIcon} title={t('security.delegation.empty')} />}
      />
      {decisions.length > 0 && (
        <section aria-labelledby="delegated-decisions" className="space-y-2">
          <h3 id="delegated-decisions" className="text-sm font-semibold text-fg">
            {t('security.delegation.decisions')}
          </h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-xs">
            {decisions.slice(0, 50).map((x, i) => (
              <li key={`${x.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-fg">
                  {t('security.delegation.decidedOnBehalf', {
                    by: nameOf(x.by, f.l),
                    grantor: nameOf(x.onBehalfOf, f.l),
                    what: x.subject ?? x.operation,
                    date: `${f.date(x.at)} ${f.time(x.at)}`
                  })}
                </span>
                {x.approve !== undefined && (
                  <Badge tone={x.approve ? 'success' : 'danger'}>
                    {t(x.approve ? 'security.delegation.approvedItem' : 'security.delegation.rejectedItem')}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <FormDialog
        schema={schema}
        serverError={create.error}
        open={creating}
        onClose={() => setCreating(false)}
        title={t('security.delegation.new')}
        description={t('security.delegation.intro')}
        submitLabel={t('settings.limits.propose')}
        busy={create.isPending}
        initial={{ includePending: 'yes' }}
        fields={[
          {
            name: 'delegateId',
            label: t('security.delegation.delegate'),
            type: 'select',
            required: true,
            full: true,
            options: employees.filter((e) => e.id !== user.id).map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          {
            name: 'areas',
            label: t('security.delegation.areas'),
            type: 'multiselect',
            required: true,
            full: true,
            options: areas.map((a) => ({ value: a, label: t(`security.delegation.area.${a}`) }))
          },
          { name: 'startsAt', label: t('security.delegation.start'), type: 'date', required: true },
          { name: 'endsAt', label: t('security.delegation.end'), type: 'date', required: true },
          {
            name: 'maxAmount',
            label: t('security.delegation.max'),
            type: 'amount',
            hint: t('security.delegation.maxHint')
          },
          {
            name: 'includePending',
            label: t('security.delegation.includePending'),
            type: 'select',
            required: true,
            full: true,
            hint: t('security.delegation.includePendingHint'),
            options: [
              { value: 'yes', label: t('security.delegation.yes') },
              { value: 'no', label: t('security.delegation.no') }
            ]
          },
          { name: 'reason', label: t('security.delegation.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ maxAmount, startsAt, endsAt, includePending, ...v }) =>
          create.mutate(
            {
              ...v,
              includePending: includePending === 'yes',
              // Whole days: from the start of the first to the end of the last.
              startsAt: new Date(`${startsAt.slice(0, 10)}T00:00:00`).toISOString(),
              endsAt: new Date(`${endsAt.slice(0, 10)}T23:59:59`).toISOString(),
              ...(maxAmount ? { maxAmount: Number(maxAmount) } : {})
            },
            {
              onSuccess: () => {
                toast.success(t('security.delegation.sent'));
                setCreating(false);
              },
              onError
            }
          )
        }
      />
      <FormDialog
        schema={z.object({ note: minText(3) })}
        serverError={decide.error}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('approvals.reject')}
        description={rejecting ? `${nameOf(rejecting.grantorId, f.l)} · ${areaNames(rejecting)}` : undefined}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[
          { name: 'note', label: t('security.delegation.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ note }) =>
          rejecting &&
          decide.mutate(
            { id: rejecting.id, approve: false, note },
            {
              onSuccess: () => {
                toast.success(t('security.delegation.rejectedToast'));
                setRejecting(null);
              },
              onError
            }
          )
        }
      />
      <ConfirmDialog
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        tone="danger"
        title={t('security.delegation.revokeTitle')}
        description={t('security.delegation.revokeBody', { name: revoking ? nameOf(revoking.delegateId, f.l) : '' })}
        confirmLabel={t('security.delegation.revoke')}
        onConfirm={() =>
          revoking &&
          revoke.mutate(
            { id: revoking.id },
            {
              onSuccess: () => {
                toast.success(t('security.delegation.revokedToast'));
                setRevoking(null);
              },
              onError
            }
          )
        }
      />
    </div>
  );
}
