import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { RefreshCwIcon } from 'lucide-react';
import type { DeviceRecord } from '../../../types/backoffice';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { minText, optionalText, text } from '../../../lib/validation';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { serviceRepository } from '../repository';

const schema = z.object({ newSerial: text(), model: optionalText(), reason: minText(3) });

/** STR-04: one unit takes another's place; the old serial keeps its history. */
export function ReplaceDeviceButton({ device }: { device: DeviceRecord }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const [open, setOpen] = useState(false);
  const replace = useCommand(serviceRepository.replaceDevice);
  return (
    <>
      <Button
        size="sm"
        icon={<RefreshCwIcon />}
        disabledReason={
          !mayCall(role, 'service', 'replaceDevice', false)
            ? t('common.noPermission')
            : device.replacedBy
              ? t('svc.rules.deviceReplaced')
              : undefined
        }
        onClick={() => setOpen(true)}
      >
        {t('svc.replace.action')}
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('svc.replace.title', { serial: device.serial })}
        description={t('svc.replace.hint')}
        submitLabel={t('svc.replace.action')}
        schema={schema}
        busy={replace.isPending}
        serverError={replace.error}
        fields={[
          { name: 'newSerial', label: t('svc.replace.newSerial'), required: true },
          { name: 'model', label: t('svc.replace.model'), placeholder: device.model },
          { name: 'reason', label: t('svc.replace.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ newSerial, model, reason }) =>
          replace.mutate(
            { serial: device.serial, newSerial, reason, ...(model ? { model } : {}) },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setOpen(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
    </>
  );
}
