import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Deal } from '../../../types/domain';
import { useListOptions } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { FormDialog } from '../../../components/ui/FormDialog';
import { lostReasonSchema } from '../schemas';
import { salesRepository } from '../repository';

interface LostReasonDialogProps {
  deal: Deal | null;
  onClose: () => void;
}

/**
 * The one form for closing a deal as Lost, from the Lost column or the deal's own button: the reason (and details,
 * required for "other"). The deal stays in its stage until the Sales Manager approves; the Sales Manager's own
 * request closes it at once.
 */
export function LostReasonDialog({ deal, onClose }: LostReasonDialogProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const request = useCommand(salesRepository.requestLost);
  // Active loss reasons from Settings › Fixed lists.
  const reasons = useListOptions('lossReasons');
  const manager = role === 'salesManager';
  return (
    <FormDialog
      key={deal?.id ?? 'none'}
      open={Boolean(deal)}
      onClose={onClose}
      size="sm"
      title={t(manager ? 'pipeline.lost.closeTitle' : 'pipeline.lost.requestTitle')}
      description={
        deal
          ? `${deal.code} · ${f.l(deal.title)} — ${t(manager ? 'pipeline.lost.closeHint' : 'pipeline.lost.requestHint')}`
          : undefined
      }
      submitLabel={t(manager ? 'pipeline.confirmLost' : 'pipeline.lost.send')}
      submitTone="danger"
      schema={lostReasonSchema}
      serverError={request.error}
      busy={request.isPending}
      fields={[
        {
          name: 'reason',
          label: t('pipeline.lostReason'),
          type: 'select',
          required: true,
          full: true,
          options: reasons
        },
        { name: 'note', label: t('pipeline.lostNote'), type: 'textarea', placeholder: t('pipeline.lostNotePh') }
      ]}
      onSubmit={({ reason, note }) =>
        deal &&
        request.mutate(
          { id: deal.id, reason, details: note || undefined },
          {
            onSuccess: (saved) => {
              toast.success(
                saved.stage === 'lost'
                  ? t('pipeline.lost.closed', { code: saved.code })
                  : t('pipeline.lost.sent', { code: saved.code })
              );
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
