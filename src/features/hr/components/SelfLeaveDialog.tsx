import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormDialog } from '../../../components/ui/FormDialog';
import { usePermission } from '../../../hooks/usePermission';
import { useProfileOf } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useAppDispatch, useAppSelector } from '../../../store';
import { closeDialog } from '../../../store/uiSlice';
import { hrRepository } from '../repository';
import { leaveRequestSchema } from '../schemas';
import { useLeaveTypes } from '../timeUi';

const DAY = 86_400_000;

/**
 * Any employee asks for leave for themselves, from Quick New, without opening the HR screens.
 * It goes to the department manager, then HR, as on the Leave page.
 */
export function SelfLeaveDialog() {
  const { t } = useTranslation();
  const f = useFormat();
  const { options: leaveTypeOptions } = useLeaveTypes();
  const dispatch = useAppDispatch();
  const open = useAppSelector((s) => s.ui.dialog === 'newLeave');
  const { user } = usePermission();
  const profileOf = useProfileOf();
  const add = useCommand(hrRepository.requestLeave);
  const close = () => dispatch(closeDialog());

  return (
    <FormDialog
      key={open ? 'self-leave-open' : 'self-leave-closed'}
      schema={leaveRequestSchema}
      serverError={add.error}
      open={open}
      onClose={close}
      title={t('hr.leave.new')}
      description={t('hr.leave.selfOnly')}
      submitLabel={t('hr.leave.submit')}
      busy={add.isPending}
      initial={{ employeeId: user.id, type: 'annual', days: '1', from: new Date().toISOString().slice(0, 10) }}
      fields={[
        {
          name: 'employeeId',
          label: t('hr.col.employee'),
          type: 'select',
          required: true,
          full: true,
          options: [{ value: user.id, label: f.l(user.name) }]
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
          hint: t('hr.leave.balanceHint', { annual: f.number(profileOf(user.id)?.balances.annual ?? 0) })
        },
        { name: 'from', label: t('hr.leave.from'), type: 'date', required: true },
        { name: 'reason', label: t('hr.leave.reason'), type: 'textarea', full: true }
      ]}
      onSubmit={(v) => {
        const from = new Date(v.from).toISOString();
        add.mutate(
          {
            employeeId: user.id,
            type: v.type,
            days: v.days,
            from,
            to: new Date(new Date(from).getTime() + (v.days - 1) * DAY).toISOString(),
            reason: v.reason || undefined
          },
          {
            onSuccess: () => {
              toast.success(t('hr.leave.sent'));
              close();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        );
      }}
    />
  );
}
