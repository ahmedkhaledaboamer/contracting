import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Field, Input } from '../../../components/ui/Input';
import { usePermission } from '../../../hooks/usePermission';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { canApproveOpeningBalances, type OpeningBalanceBatch } from '../contracts';
import { migrationRepository, openingBalanceKeys } from '../repository';

/** Migrated opening balances waiting for the Accountant: approve (posts the opening entry) or reject with a reason. */
export function OpeningBalanceApprovals() {
  const { role } = usePermission();
  const allowed = canApproveOpeningBalances(role);
  const batches = useQuery({
    queryKey: openingBalanceKeys.all,
    queryFn: ({ signal }) => migrationRepository.listOpeningBalances(undefined, signal),
    enabled: allowed
  });
  const pending = (batches.data ?? []).filter((batch) => batch.status === 'pendingApproval');
  if (!allowed || pending.length === 0) return null;
  return (
    <>
      {pending.map((batch) => (
        <PendingBatch key={batch.id} batch={batch} />
      ))}
    </>
  );
}

function PendingBatch({ batch }: { batch: OpeningBalanceBatch }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [reason, setReason] = useState('');
  const approve = useCommand(migrationRepository.approveOpeningBalances);
  const reject = useCommand(migrationRepository.rejectOpeningBalances);
  const onError = (error: unknown) => toast.error(errorText(t, error));

  return (
    <Card className="space-y-3 border-warning/40 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t('migration.opening.pendingTitle')}</h2>
        <p className="text-sm text-fg-muted">
          {t('migration.opening.pendingBody', {
            date: f.date(batch.asOf),
            lines: batch.lines.length,
            debit: f.money(batch.debit),
            credit: f.money(batch.credit)
          })}
        </p>
      </div>
      <table className="w-full max-w-lg text-xs">
        <thead>
          <tr className="text-fg-subtle">
            <th className="p-1 text-start">{t('migration.fields.accountCode')}</th>
            <th className="p-1 text-end">{t('migration.fields.debit')}</th>
            <th className="p-1 text-end">{t('migration.fields.credit')}</th>
          </tr>
        </thead>
        <tbody>
          {batch.lines.map((line) => (
            <tr key={line.accountCode} className="border-t border-line">
              <td className="p-1 font-mono">{line.accountCode}</td>
              <td className="p-1 text-end tabular-nums">{line.debit ? f.money(line.debit) : '—'}</td>
              <td className="p-1 text-end tabular-nums">{line.credit ? f.money(line.credit) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          variant="primary"
          size="sm"
          loading={approve.isPending}
          onClick={() =>
            approve.mutate(
              { id: batch.id },
              {
                onSuccess: (result) => toast.success(t('migration.opening.posted', { code: result.entryCode })),
                onError
              }
            )
          }
        >
          {t('migration.opening.approve')}
        </Button>
        <Field label={t('migration.opening.reason')} htmlFor={`reject-${batch.id}`} className="min-w-64">
          <Input id={`reject-${batch.id}`} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <Button
          variant="danger"
          size="sm"
          loading={reject.isPending}
          disabledReason={reason.trim() ? undefined : t('migration.errors.reasonRequired')}
          onClick={() =>
            reject.mutate(
              { id: batch.id, reason: reason.trim() },
              { onSuccess: () => toast.success(t('migration.opening.rejectedToast')), onError }
            )
          }
        >
          {t('migration.opening.reject')}
        </Button>
      </div>
    </Card>
  );
}
