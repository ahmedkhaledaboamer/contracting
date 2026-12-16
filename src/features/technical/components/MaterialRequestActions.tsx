import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BanIcon, CheckIcon, XIcon } from 'lucide-react';
import type { MaterialRequest } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { mayCall } from '../../../lib/accessPolicy';
import { usePermission } from '../../../hooks/usePermission';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useProjects } from '../../operations/api';
import { materialRequestBlocker } from '../../procurement/approval';
import { procurementRepository } from '../../procurement/repository';
import { mrReasonSchema } from '../schemas';

/** Approve, reject or cancel a material request, for whoever may. */
export function MaterialRequestActions({ mr }: { mr: MaterialRequest }) {
  const { t } = useTranslation();
  const { role, user } = usePermission();
  const projects = useProjects();
  const decide = useCommand(procurementRepository.decideMaterialRequests);
  const cancel = useCommand(procurementRepository.cancelMaterialRequest);
  const [asking, setAsking] = useState<'reject' | 'cancel' | null>(null);
  if (!mayCall(role, 'procurement', 'decideMaterialRequests', false)) return null;
  const project = projects.data?.find((p) => p.id === mr.projectId);
  const blocked = materialRequestBlocker(mr, project, role, user.id);
  const done = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setAsking(null);
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  };
  return (
    <>
      {mr.status === 'pending' && (
        <>
          <Button
            size="sm"
            variant="primary"
            icon={<CheckIcon />}
            loading={decide.isPending}
            disabledReason={blocked ? t(blocked) : undefined}
            onClick={() => decide.mutate({ ids: [mr.id], approve: true }, done)}
          >
            {t('approvals.approve')}
          </Button>
          <Button
            size="sm"
            icon={<XIcon />}
            disabledReason={blocked && blocked !== 'proc.mr.err.overBoqApprover' ? t(blocked) : undefined}
            onClick={() => setAsking('reject')}
          >
            {t('approvals.reject')}
          </Button>
        </>
      )}
      {['pending', 'reserved', 'inProcurement'].includes(mr.status) && mr.projectId && (
        <Button size="sm" variant="ghost" icon={<BanIcon />} onClick={() => setAsking('cancel')}>
          {t('stk.mr.cancel')}
        </Button>
      )}
      <FormDialog
        key={asking ?? 'none'}
        schema={mrReasonSchema}
        serverError={asking === 'cancel' ? cancel.error : decide.error}
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`${asking === 'cancel' ? t('stk.mr.cancel') : t('approvals.reject')} · ${mr.code}`}
        description={asking === 'cancel' ? t('stk.mr.cancelHint') : undefined}
        submitLabel={t('common.confirm')}
        submitTone="danger"
        busy={decide.isPending || cancel.isPending}
        fields={[{ name: 'reason', label: t('stk.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) =>
          asking === 'cancel'
            ? cancel.mutate({ id: mr.id, reason: v.reason }, done)
            : decide.mutate({ ids: [mr.id], approve: false, comment: v.reason }, done)
        }
      />
    </>
  );
}
