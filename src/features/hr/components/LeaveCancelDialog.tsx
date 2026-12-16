import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { LeaveRequest } from '../../../types/backoffice';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { hrRepository } from '../repository';
import { optionalReasonSchema } from '../schemas';

/** The employee (or HR) withdraws a leave request, with an optional reason. */
export function LeaveCancelDialog({ request, onClose }: { request: LeaveRequest | null; onClose: () => void }) {
  const { t } = useTranslation();
  const cancel = useCommand(hrRepository.cancelLeave);
  return (
    <FormDialog
      key={request?.id ?? 'request-none'}
      schema={optionalReasonSchema}
      serverError={cancel.error}
      open={request !== null}
      onClose={onClose}
      title={t('hr.leave.cancel.title', { code: request?.code ?? '' })}
      description={t('hr.leave.cancel.body')}
      submitLabel={t('hr.leave.cancel.confirm')}
      submitTone="danger"
      busy={cancel.isPending}
      fields={[{ name: 'reason', label: t('hr.leave.cancel.reason'), type: 'textarea' }]}
      onSubmit={(v) =>
        request &&
        cancel.mutate(
          { id: request.id, reason: v.reason || undefined },
          {
            onSuccess: () => {
              toast.success(t('hr.leave.cancel.done'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
