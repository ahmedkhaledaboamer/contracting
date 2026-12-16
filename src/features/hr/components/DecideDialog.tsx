import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormDialog } from '../../../components/ui/FormDialog';
import type { RepositoryMethod } from '../../../lib/api/contract';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { decisionSchema } from '../payUi';

export interface DecideTarget {
  id: string;
  title: string;
  approve: boolean;
  /** Approving needs a reason too (the answer to a dispute). */
  needsReason?: boolean;
}

/** Approves or rejects one pay record, with the reason. */
export function DecideDialog({
  target,
  onClose,
  command
}: {
  target: DecideTarget | null;
  onClose: () => void;
  command: RepositoryMethod<{ id: string; approve: boolean; reason?: string }, unknown>;
}) {
  const { t } = useTranslation();
  const decide = useCommand(command);
  const required = Boolean(target && (!target.approve || target.needsReason));
  return (
    <FormDialog
      key={target ? `${target.id}-${target.approve}` : 'none'}
      open={target !== null}
      onClose={onClose}
      size="sm"
      title={target ? `${t(target.approve ? 'hr.pay.approve' : 'hr.pay.reject')} · ${target.title}` : ''}
      submitLabel={t(target?.approve ? 'hr.pay.approve' : 'hr.pay.reject')}
      submitTone={target?.approve ? 'primary' : 'danger'}
      busy={decide.isPending}
      schema={decisionSchema(required)}
      serverError={decide.error}
      fields={[{ name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required }]}
      onSubmit={({ reason }) =>
        target &&
        decide.mutate(
          { id: target.id, approve: target.approve, reason },
          {
            onSuccess: () => {
              toast.success(t('common.updated'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
