import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Client } from '../../../types/domain';
import { cities } from '../../../config/cities';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { FormDialog } from '../../../components/ui/FormDialog';
import { clientsRepository } from '../repository';
import { clientDetailsSchema } from '../schemas';
import { formatLocation, parseLocation } from '../../maps/geo';
import { useFeature } from '../../../hooks/useLookups';

/**
 * Edits a client's (and its open leads') details: name, main contact, phone, email, B2C / B2B and city.
 * Used from the Client 360 header and the Leads list.
 */
export function ClientDetailsDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const update = useCommand(clientsRepository.update, undefined, { editing: client?.id });
  const main = client?.contacts[0];
  const mapsOn = useFeature('maps');

  return (
    <FormDialog
      key={client?.id ?? 'none'}
      schema={clientDetailsSchema}
      serverError={update.error}
      open={client !== null}
      onClose={onClose}
      title={t('crmForms.client.title')}
      description={client ? `${client.code} · ${f.l(client.name)}` : undefined}
      submitLabel={t('common.save')}
      busy={update.isPending}
      initial={{
        name: client ? f.l(client.name) : '',
        contact: main ? f.l(main.name) : '',
        phone: main?.phone ?? '',
        email: main?.email ?? '',
        type: client ? (client.type === 'individual' ? 'individual' : 'company') : '',
        cityId: client?.cityId ?? '',
        // The contact's role holds the job title ("Owner" is the default for an individual).
        jobTitle: client && client.type !== 'individual' && main ? f.l(main.role) : '',
        address: client?.address ?? '',
        trn: client?.trn ?? '',
        location: client?.location ? formatLocation(client.location) : ''
      }}
      fields={[
        { name: 'name', label: t('crmForms.client.name'), required: true, full: true },
        { name: 'contact', label: t('crmForms.client.contact'), required: true },
        { name: 'phone', label: t('crmForms.client.phone'), required: true },
        { name: 'email', label: t('crmForms.client.email'), hint: t('crmForms.client.emailHint') },
        {
          name: 'type',
          label: t('crmForms.client.type'),
          type: 'select',
          required: true,
          options: [
            { value: 'individual', label: t('crmForms.client.b2c') },
            { value: 'company', label: t('crmForms.client.b2b') }
          ]
        },
        {
          name: 'cityId',
          label: t('crmForms.client.city'),
          type: 'select',
          required: true,
          full: true,
          options: cities.map((c) => ({ value: c.id, label: f.l(c.name) }))
        },
        {
          name: 'jobTitle',
          label: t('lead.jobTitle'),
          required: true,
          showWhen: (v) => v.type === 'company'
        },
        {
          name: 'address',
          label: t('lead.companyAddress'),
          required: true,
          full: true,
          showWhen: (v) => v.type === 'company'
        },
        {
          name: 'trn',
          label: t('crmForms.client.trn'),
          hint: t('crmForms.client.trnHint'),
          full: true,
          showWhen: (v) => v.type === 'company'
        },
        {
          name: 'location',
          label: t('crmForms.client.location'),
          hint: t('crmForms.client.locationHint'),
          placeholder: '25.2048, 55.2708',
          full: true,
          showWhen: () => mapsOn
        }
      ]}
      onSubmit={(v) =>
        client &&
        update.mutate(
          {
            id: client.id,
            ...v,
            // Sent as "lat, lng" whichever way it was entered; not at all while maps are off (Settings › Features).
            location: mapsOn
              ? (() => {
                  const point = parseLocation(v.location);
                  return point ? formatLocation(point) : '';
                })()
              : undefined
          },
          {
            onSuccess: () => {
              toast.success(t('crmForms.client.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
