import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { CheckIcon, ShieldCheckIcon, XIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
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
import type { ColumnDef } from '../../../lib/table';
import { minText } from '../../../lib/validation';
import { securityRepository, sensitiveChangeKeys } from '../repository';
import { SENSITIVE_CHANGE_APPROVERS, type SensitiveChange } from '../sensitiveChanges';

const TONE = { pending: 'warning', approved: 'success', rejected: 'danger' } as const;

/** A long text (a legal text's wording) cut for the table; the full wording is in Settings. */
const clip = (text: string) => (text.length > 160 ? `${text.slice(0, 160)}…` : text);

/** One side of a change, field by field ("iban: ••••3456"). */
/** A list by its items, an object (a template's texts and parts) by its filled entries. */
const shown = (value: unknown): string =>
  Array.isArray(value)
    ? value.join(', ') || '—'
    : value && typeof value === 'object'
      ? Object.entries(value)
          .filter(([, v]) => v !== '')
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(', ') || '—'
      : clip(String(value ?? '—'));

const describe = (values: Record<string, unknown>) =>
  Object.entries(values)
    .map(([key, value]) => `${key}: ${shown(value)}`)
    .join(' · ');

/**
 * S-5, S-6, ROL-01: changes that take a second person — the company's legal name, IBAN or TRN (CEO or GM), an
 * employee's salary IBAN (Accounts) and a sensitive role given by the System Administrator (CEO or GM). Shown with
 * the before and after (a bank number by its last four); whoever proposed one cannot decide it, a rejection says why.
 */
export function SensitiveChangesPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const nameOf = useEmployeeName();
  const k = useColumnKit<SensitiveChange>();
  const list = useQuery({
    queryKey: sensitiveChangeKeys.all,
    queryFn: ({ signal }) => securityRepository.listSensitiveChanges(undefined, signal)
  });
  const decide = useCommand(securityRepository.decideSensitiveChange);
  const [rejecting, setRejecting] = useState<SensitiveChange | null>(null);
  const canDecide = mayCall(role, 'security', 'decideSensitiveChange', false);
  const onError = (error: unknown) => toast.error(errorText(t, error));

  const blocked = (c: SensitiveChange) =>
    c.proposedBy === user.id
      ? t('security.changes.err.own')
      : !SENSITIVE_CHANGE_APPROVERS[c.kind].includes(role)
        ? t('security.changes.err.approver')
        : undefined;

  const actions = (c: SensitiveChange) =>
    c.status === 'pending' && canDecide ? (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          loading={decide.isPending}
          disabledReason={blocked(c)}
          onClick={() =>
            decide.mutate(
              { id: c.id, approve: true },
              { onSuccess: () => toast.success(t('security.changes.approvedToast')), onError }
            )
          }
        >
          {t('approvals.approve')}
        </Button>
        <Button size="xs" variant="ghost" icon={<XIcon />} disabledReason={blocked(c)} onClick={() => setRejecting(c)}>
          {t('approvals.reject')}
        </Button>
      </>
    ) : null;

  const columns = useMemo<ColumnDef<SensitiveChange>[]>(
    () => [
      k.text('kind', t('security.changes.kindLabel'), (c) => t(`security.changes.kind.${c.kind}`)),
      k.text('target', t('security.changes.target'), (c) =>
        c.kind === 'companyIdentity'
          ? t('security.changes.company')
          : c.kind === 'documentTemplate'
            ? t(`settings.docTemplates.kind.${c.target}`)
            : c.kind === 'legalText'
              ? t(`settings.legal.kind.${c.target}`)
              : nameOf(c.target, f.l)
      ),
      k.text('before', t('security.changes.before'), (c) => describe(c.before)),
      k.text('after', t('security.changes.after'), (c) => describe(c.after)),
      k.employee('proposedBy', t('security.changes.proposedBy'), (c) => c.proposedBy),
      k.date('proposedAt', t('security.changes.proposedAt'), (c) => c.proposedAt),
      {
        id: 'status',
        accessorFn: (c) => c.status,
        header: t('security.changes.status'),
        meta: { label: t('security.changes.status'), exportValue: (c) => t(`security.changes.state.${c.status}`) },
        cell: ({ row }) => (
          <Badge tone={TONE[row.original.status]} dot>
            {t(`security.changes.state.${row.original.status}`)}
            {row.original.note ? ` · ${row.original.note}` : ''}
          </Badge>
        )
      },
      k.actions(actions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions read the latest dialog state
    [k, t, f, role, user.id, decide.isPending]
  );

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-fg-muted">{t('security.changes.intro')}</p>
      <DataTable<SensitiveChange>
        data={list.data ?? []}
        columns={columns}
        getRowId={(c) => c.id}
        isLoading={list.isLoading}
        isError={list.isError}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState icon={ShieldCheckIcon} title={t('security.changes.empty')} />}
      />
      <FormDialog
        schema={z.object({ note: minText(3) })}
        serverError={decide.error}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('approvals.reject')}
        description={rejecting ? t(`security.changes.kind.${rejecting.kind}`) : undefined}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[{ name: 'note', label: t('security.changes.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={({ note }) =>
          rejecting &&
          decide.mutate(
            { id: rejecting.id, approve: false, note },
            {
              onSuccess: () => {
                toast.success(t('security.changes.rejectedToast'));
                setRejecting(null);
              },
              onError
            }
          )
        }
      />
    </div>
  );
}
