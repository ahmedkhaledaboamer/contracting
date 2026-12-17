import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useCreateFollowUp } from '../recordsApi';
import { channels } from '../followUpChannels';
import { useClientList } from '../../../hooks/useLookups';
import { followUpSchema } from '../schemas';

/** Logs a client activity; used by Client Follow-up and the Client 360 header. */
export function FollowUpDialog({ open, onClose, clientId }: { open: boolean; onClose: () => void; clientId?: string }) {
  const clients = useClientList();
  const { t } = useTranslation();
  const f = useFormat();
  const { user, ownDataOnly } = usePermission();
  const create = useCreateFollowUp();
  const clientOptions = clients
    .filter((c) => !ownDataOnly || c.ownerId === user.id)
    .map((c) => ({ value: c.id, label: f.l(c.name) }));

  return (
    <FormDialog
      schema={followUpSchema}
      serverError={create.error}
      open={open}
      onClose={onClose}
      title={t('followups.new')}
      submitLabel={t('common.add')}
      busy={create.isPending}
      initial={{ clientId: clientId ?? '', dueDate: new Date().toISOString().slice(0, 10) }}
      fields={[
        {
          name: 'clientId',
          label: t('followups.col.client'),
          type: 'select',
          required: true,
          full: true,
          options: clientOptions
        },
        {
          name: 'channel',
          label: t('followups.col.channel'),
          type: 'select',
          required: true,
          options: channels.map((c) => ({ value: c, label: t(`followups.channel.${c}`) }))
        },
        { name: 'dueDate', label: t('followups.col.due'), type: 'date', required: true },
        { name: 'subject', label: t('followups.col.subject'), required: true, full: true }
      ]}
      onSubmit={(v) =>
        create.mutate(
          {
            clientId: v.clientId,
            ownerId: user.id,
            channel: v.channel,
            subject: { en: v.subject, ar: v.subject },
            dueDate: new Date(v.dueDate).toISOString(),
            status: 'pending'
          },
          {
            onSuccess: () => {
              toast.success(t('common.created'));
              onClose();
            },
            onError: () => toast.error(t('common.errorTitle'))
          }
        )
      }
    />
  );
}
