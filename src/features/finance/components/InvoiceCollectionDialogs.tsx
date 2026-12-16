import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Invoice } from '../../../types/backoffice';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { FormDialog } from '../../../components/ui/FormDialog';
import { isDisputed, openBalance, retentionHeld, retentionUnreleased } from '../../../utils/finance';
import { financeRepository } from '../repository';
import { disputeSchema, resolveDisputeSchema, retentionSchema, upToSchema, writeOffSchema } from '../schemas';

export type CollectionAction = { invoice: Invoice; kind: 'retention' | 'dispute' | 'writeOff' };

/**
 * DASH-07: retention and disputes on an invoice; FIN-06: the request to write off its balance. Retention: record the share the client holds back and its release
 * date, or release it once due. Dispute: record what the client disputes, or how it was settled.
 */
export function InvoiceCollectionDialogs({
  action,
  onClose
}: {
  action: CollectionAction | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const setRetention = useCommand(financeRepository.setRetention);
  const release = useCommand(financeRepository.releaseRetention);
  const raise = useCommand(financeRepository.raiseDispute);
  const resolve = useCommand(financeRepository.resolveDispute);
  const writeOff = useCommand(financeRepository.requestWriteOff);
  const inv = action?.invoice;
  const done = (key: string) => (i: Invoice) => {
    toast.success(t(key, { code: i.code }));
    onClose();
  };
  const failed = (error: unknown) => toast.error(errorText(t, error));

  if (!inv || !action) return null;

  if (action.kind === 'writeOff')
    return (
      <FormDialog
        key={`${inv.id}-wo`}
        open
        onClose={onClose}
        schema={writeOffSchema(openBalance(inv))}
        initial={{ amount: String(openBalance(inv)) }}
        serverError={writeOff.error}
        title={t('finance.wo.title', { code: inv.code })}
        description={t('finance.wo.hint', { amount: f.money(openBalance(inv)) })}
        submitLabel={t('finance.wo.request')}
        submitTone="danger"
        busy={writeOff.isPending}
        fields={[
          { name: 'amount', label: t('finance.wo.amount'), type: 'amount', required: true },
          { name: 'reason', label: t('finance.wo.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          writeOff.mutate(
            { id: inv.id, reason: v.reason, amount: v.amount },
            { onSuccess: done('finance.wo.requested'), onError: failed }
          )
        }
      />
    );

  if (action.kind === 'retention') {
    const held = inv.retention && !inv.retention.releasedAt;
    if (held)
      return (
        <FormDialog
          key={`${inv.id}-release`}
          open
          onClose={onClose}
          schema={upToSchema(retentionUnreleased(inv))}
          initial={{ amount: String(retentionUnreleased(inv)) }}
          serverError={release.error}
          busy={release.isPending}
          title={t('finance.ret.title', { code: inv.code })}
          description={t('finance.ret.held', {
            amount: f.money(retentionHeld(inv)),
            pct: f.percent(inv.retention!.percent, 2),
            date: f.date(inv.retention!.releaseDate)
          })}
          submitLabel={t('finance.ret.release')}
          fields={[{ name: 'amount', label: t('finance.ret.releaseAmount'), type: 'amount', required: true }]}
          onSubmit={(v) =>
            release.mutate(
              { id: inv.id, amount: v.amount },
              { onSuccess: done('finance.ret.releasedDone'), onError: failed }
            )
          }
        />
      );
    return (
      <FormDialog
        key={inv.id}
        open
        onClose={onClose}
        schema={retentionSchema}
        serverError={setRetention.error}
        title={t('finance.ret.title', { code: inv.code })}
        description={t('finance.ret.hint')}
        submitLabel={t('finance.ret.save')}
        busy={setRetention.isPending}
        initial={{ basis: 'percent', value: '10', releaseDate: inv.dueDate.slice(0, 10) }}
        fields={[
          {
            name: 'basis',
            label: t('finance.ret.basis'),
            type: 'select',
            required: true,
            options: [
              { value: 'percent', label: t('finance.ret.percent') },
              { value: 'amount', label: t('finance.ret.amount') }
            ]
          },
          { name: 'value', label: t('finance.ret.value'), type: 'amount', required: true },
          { name: 'releaseDate', label: t('finance.ret.releaseDate'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          setRetention.mutate(
            { id: inv.id, [v.basis]: v.value, releaseDate: v.releaseDate },
            { onSuccess: done('finance.ret.saved'), onError: failed }
          )
        }
      />
    );
  }

  if (isDisputed(inv))
    return (
      <FormDialog
        key={`${inv.id}-resolve`}
        open
        onClose={onClose}
        schema={resolveDisputeSchema}
        serverError={resolve.error}
        title={t('finance.dispute.title', { code: inv.code })}
        description={t('finance.dispute.openSince', {
          date: f.date(inv.dispute!.raisedAt),
          reason: inv.dispute!.reason
        })}
        submitLabel={t('finance.dispute.resolve')}
        busy={resolve.isPending}
        fields={[
          { name: 'resolution', label: t('finance.dispute.resolution'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          resolve.mutate(
            { id: inv.id, resolution: v.resolution },
            { onSuccess: done('finance.dispute.resolved'), onError: failed }
          )
        }
      />
    );
  return (
    <FormDialog
      key={`${inv.id}-raise`}
      open
      onClose={onClose}
      schema={disputeSchema}
      serverError={raise.error}
      title={t('finance.dispute.title', { code: inv.code })}
      description={t('finance.dispute.hint')}
      submitLabel={t('finance.dispute.raise')}
      submitTone="danger"
      busy={raise.isPending}
      fields={[{ name: 'reason', label: t('finance.dispute.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) =>
        raise.mutate({ id: inv.id, reason: v.reason }, { onSuccess: done('finance.dispute.raised'), onError: failed })
      }
    />
  );
}
