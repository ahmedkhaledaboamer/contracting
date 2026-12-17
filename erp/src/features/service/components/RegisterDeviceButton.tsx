import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ScanBarcodeIcon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import { systems } from '../../../config/systems';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { useProjectList } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { deviceSchema } from '../schemas';
import { serviceRepository } from '../repository';

/** Registers an installed device with the serial number on it: its warranty and service history start here. */
export function RegisterDeviceButton() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const projects = useProjectList();
  const register = useCommand(serviceRepository.registerDevice);
  const [open, setOpen] = useState(false);
  if (!mayCall(role, 'service', 'registerDevice', false)) return null;
  return (
    <>
      <Button size="sm" icon={<ScanBarcodeIcon />} onClick={() => setOpen(true)}>
        {t('stk.device.register')}
      </Button>
      <FormDialog
        key={open ? 'open' : 'closed'}
        schema={deviceSchema}
        serverError={register.error}
        open={open}
        onClose={() => setOpen(false)}
        title={t('stk.device.register')}
        description={t('stk.device.hint')}
        submitLabel={t('common.save')}
        busy={register.isPending}
        fields={[
          {
            name: 'projectId',
            label: t('projects.pick'),
            type: 'select',
            required: true,
            full: true,
            options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }))
          },
          {
            name: 'system',
            label: t('materials.col.system'),
            type: 'select',
            required: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { name: 'model', label: t('materials.col.model'), required: true },
          { name: 'serial', label: t('stk.device.serial'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          register.mutate(
            { ...v, system: v.system as SystemId },
            {
              onSuccess: (d) => {
                toast.success(t('stk.device.done', { serial: d.serial }));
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
