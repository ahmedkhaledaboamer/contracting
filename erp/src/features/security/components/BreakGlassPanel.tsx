import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { CheckIcon, ShieldAlertIcon, ShieldPlusIcon, Undo2Icon, XIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { getRole } from '../../../lib/permissions';
import type { ColumnDef } from '../../../lib/table';
import { minText } from '../../../lib/validation';
import type { RoleId } from '../../../types/domain';
import { BREAK_GLASS_MAX_HOURS, GRANTABLE_ROLES } from '../breakGlassEngine';
import { breakGlassKeys, securityRepository, type BreakGlassGrant } from '../repository';

const schema = z.object({
  roles: z.array(z.string()).optional(),
  operations: z.string().trim().optional(),
  hours: z.string().trim().regex(/^\d+$/, 'security.breakGlass.err.hours'),
  reason: minText(10)
});

const TONE = {
  pending: 'warning',
  approved: 'danger',
  rejected: 'neutral',
  revoked: 'neutral',
  expired: 'neutral'
} as const;

/**
 * Break-glass access in Settings › Security: the System Administrator asks for specific roles or operations for a few
 * hours; the CEO or GM (never the requester) approves or rejects it; either can end it early. Every call made with a
 * grant is listed under it.
 */
export function BreakGlassPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const nameOf = useEmployeeName();
  const k = useColumnKit<BreakGlassGrant>();
  const canList = mayCall(role, 'security', 'listBreakGlass', true);
  const list = useQuery({
    queryKey: breakGlassKeys.all,
    queryFn: ({ signal }) => securityRepository.listBreakGlass(undefined, signal),
    enabled: canList
  });
  const request = useCommand(securityRepository.requestBreakGlass);
  const decide = useCommand(securityRepository.decideBreakGlass);
  const revoke = useCommand(securityRepository.revokeBreakGlass);
  const [requesting, setRequesting] = useState(false);
  const [rejecting, setRejecting] = useState<BreakGlassGrant | null>(null);
  const [revoking, setRevoking] = useState<BreakGlassGrant | null>(null);
  const canRequest = mayCall(role, 'security', 'requestBreakGlass', false);
  const canDecide = mayCall(role, 'security', 'decideBreakGlass', false);
  const onError = (error: unknown) => toast.error(errorText(t, error));
  const scope = (g: BreakGlassGrant) =>
    [...g.roles.map((r) => f.l(getRole(r).label)), ...g.operations].join(', ') || '—';
  const actions = useMemo(
    () =>
      (list.data ?? [])
        .flatMap((g) => g.actions.map((a) => ({ ...a, grantId: g.id, by: g.requesterId })))
        .sort((a, b) => b.at.localeCompare(a.at)),
    [list.data]
  );

  const rowActions = (g: BreakGlassGrant) => {
    const own = g.requesterId === user.id;
    return (
      <>
        {g.status === 'pending' && canDecide && (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              loading={decide.isPending}
              disabledReason={own ? t('security.breakGlass.err.own') : undefined}
              onClick={() =>
                decide.mutate(
                  { id: g.id, approve: true },
                  { onSuccess: () => toast.success(t('security.breakGlass.approvedToast')), onError }
                )
              }
            >
              {t('approvals.approve')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={own ? t('security.breakGlass.err.own') : undefined}
              onClick={() => setRejecting(g)}
            >
              {t('approvals.reject')}
            </Button>
          </>
        )}
        {(g.status === 'pending' || g.active) && (own || canDecide) && (
          <Button size="xs" variant="ghost" icon={<Undo2Icon />} onClick={() => setRevoking(g)}>
            {t('security.breakGlass.revoke')}
          </Button>
        )}
      </>
    );
  };

  const columns = useMemo<ColumnDef<BreakGlassGrant>[]>(
    () => [
      k.employee('requester', t('security.breakGlass.requester'), (g) => g.requesterId),
      k.text('scope', t('security.breakGlass.scope'), scope),
      k.text('hours', t('security.breakGlass.hours'), (g) => String(g.hours)),
      k.text('reason', t('security.breakGlass.reason'), (g) => (g.note ? `${g.reason} · ${g.note}` : g.reason)),
      k.text('until', t('security.breakGlass.until'), (g) =>
        g.endsAt ? `${f.date(g.endsAt)} ${f.time(g.endsAt)}` : '—'
      ),
      {
        id: 'status',
        accessorFn: (g) => g.status,
        header: t('security.breakGlass.status'),
        meta: {
          label: t('security.breakGlass.status'),
          exportValue: (g) => t(`security.breakGlass.state.${g.status}`)
        },
        cell: ({ row }) => (
          <Badge tone={row.original.active ? 'danger' : TONE[row.original.status]} dot>
            {t(
              row.original.active
                ? 'security.breakGlass.state.active'
                : `security.breakGlass.state.${row.original.status}`
            )}
          </Badge>
        )
      },
      k.actions(rowActions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions read the latest dialogs state
    [k, t, f, role, user.id, decide.isPending]
  );

  if (!canList) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-fg-muted">
          {t('security.breakGlass.intro', { hours: BREAK_GLASS_MAX_HOURS })}
        </p>
        {canRequest && (
          <Button variant="primary" size="sm" icon={<ShieldPlusIcon />} onClick={() => setRequesting(true)}>
            {t('security.breakGlass.new')}
          </Button>
        )}
      </div>
      <DataTable<BreakGlassGrant>
        data={list.data ?? []}
        columns={columns}
        getRowId={(g) => g.id}
        isLoading={list.isLoading}
        isError={list.isError}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState icon={ShieldAlertIcon} title={t('security.breakGlass.empty')} />}
      />
      {actions.length > 0 && (
        <section aria-labelledby="break-glass-actions" className="space-y-2">
          <h3 id="break-glass-actions" className="text-sm font-semibold text-fg">
            {t('security.breakGlass.actions')}
          </h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-xs">
            {actions.slice(0, 100).map((a, i) => (
              <li key={`${a.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-fg">
                  {t('security.breakGlass.actionLine', {
                    by: nameOf(a.by, f.l),
                    what: `${a.method} ${a.operation}${a.subject ? ` · ${a.subject}` : ''}`,
                    date: `${f.date(a.at)} ${f.time(a.at)}`
                  })}
                </span>
                <span className="flex items-center gap-1">
                  {a.elevated && <Badge tone="danger">{t('security.breakGlass.elevated')}</Badge>}
                  <Badge tone={a.status < 400 ? 'success' : 'neutral'}>{a.status}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <FormDialog
        schema={schema}
        serverError={request.error}
        open={requesting}
        onClose={() => setRequesting(false)}
        title={t('security.breakGlass.new')}
        description={t('security.breakGlass.intro', { hours: BREAK_GLASS_MAX_HOURS })}
        submitLabel={t('security.breakGlass.send')}
        busy={request.isPending}
        initial={{ hours: '1' }}
        fields={[
          {
            name: 'roles',
            label: t('security.breakGlass.roles'),
            type: 'multiselect',
            full: true,
            options: GRANTABLE_ROLES.map((r) => ({ value: r, label: f.l(getRole(r).label) }))
          },
          {
            name: 'operations',
            label: t('security.breakGlass.operations'),
            type: 'textarea',
            full: true,
            hint: t('security.breakGlass.operationsHint')
          },
          {
            name: 'hours',
            label: t('security.breakGlass.hours'),
            type: 'quantity',
            required: true,
            hint: t('security.breakGlass.hoursHint', { hours: BREAK_GLASS_MAX_HOURS })
          },
          { name: 'reason', label: t('security.breakGlass.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ roles, operations, hours, reason }) =>
          request.mutate(
            {
              roles: (roles ?? []) as RoleId[],
              operations: (operations ?? '')
                .split(/[\s,]+/)
                .map((o) => o.trim())
                .filter(Boolean),
              hours: Number(hours),
              reason
            },
            {
              onSuccess: () => {
                toast.success(t('security.breakGlass.sent'));
                setRequesting(false);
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
        description={rejecting ? `${nameOf(rejecting.requesterId, f.l)} · ${scope(rejecting)}` : undefined}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[{ name: 'note', label: t('security.breakGlass.note'), type: 'textarea', required: true, full: true }]}
        onSubmit={({ note }) =>
          rejecting &&
          decide.mutate(
            { id: rejecting.id, approve: false, note },
            {
              onSuccess: () => {
                toast.success(t('security.breakGlass.rejectedToast'));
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
        title={t('security.breakGlass.revokeTitle')}
        description={t('security.breakGlass.revokeBody')}
        confirmLabel={t('security.breakGlass.revoke')}
        onConfirm={() =>
          revoking &&
          revoke.mutate(
            { id: revoking.id },
            {
              onSuccess: () => {
                toast.success(t('security.breakGlass.revokedToast'));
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
