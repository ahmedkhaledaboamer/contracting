import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormDialog } from '../../../components/ui/FormDialog';
import { notificationPrefKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import type { NotificationType } from '../../../types/domain';
import { insightsRepository } from '../repository';
import { digestModes, MANDATORY_NOTIFICATIONS, notificationTypes } from '../notificationPrefs';
import { PushDevicesPanel } from './PushDevicesPanel';

const schema = z
  .object({
    inApp: z
      .array(z.string())
      .refine(
        (list) => MANDATORY_NOTIFICATIONS.every((t) => list.includes(t)),
        'notifications.prefs.blocked.mandatory'
      ) as unknown as z.ZodType<NotificationType[], string[]>,
    email: z.array(z.string()) as unknown as z.ZodType<NotificationType[], string[]>,
    push: z.array(z.string()) as unknown as z.ZodType<NotificationType[], string[]>,
    digest: z.enum(digestModes),
    digestDay: z.string(),
    quietFrom: z.string(),
    quietTo: z.string()
  })
  .refine((v) => v.digest !== 'weekly' || /^[1-7]$/.test(v.digestDay), {
    path: ['digestDay'],
    message: 'notifications.prefs.blocked.digest'
  })
  .refine((v) => (v.quietFrom === '') === (v.quietTo === '') && (v.quietFrom === '' || v.quietFrom !== v.quietTo), {
    path: ['quietTo'],
    message: 'notifications.prefs.blocked.quiet'
  });

/** ISO weekdays, 1 (Monday) to 7 (Sunday). */
const weekdays = [1, 2, 3, 4, 5, 6, 7];

const hours = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }));

/** The signed-in user's notification preferences, from the user menu. */
export function NotificationPrefsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: notificationPrefKeys.list(),
    queryFn: ({ signal }) => insightsRepository.notificationPrefs(undefined, signal),
    enabled: open
  });
  const save = useCommand(insightsRepository.setNotificationPrefs);
  const options = (mandatoryLocked: boolean) =>
    notificationTypes.map((type) => {
      const locked = mandatoryLocked && MANDATORY_NOTIFICATIONS.includes(type);
      return {
        value: type,
        label: locked
          ? t('notifications.prefs.alwaysOn', { type: t(`notifications.prefs.type.${type}`) })
          : t(`notifications.prefs.type.${type}`),
        disabled: locked
      };
    });

  return (
    <FormDialog
      key={data ? 'loaded' : 'loading'}
      schema={schema}
      serverError={save.error}
      open={open && data !== undefined}
      onClose={onClose}
      title={t('notifications.prefs.title')}
      description={t('notifications.prefs.subtitle')}
      submitLabel={t('common.save')}
      busy={save.isPending}
      initial={
        data
          ? {
              inApp: data.inApp,
              email: data.email,
              push: data.push,
              digest: data.digest,
              digestDay: String(data.digestDay),
              quietFrom: data.quiet ? String(data.quiet.from) : '',
              quietTo: data.quiet ? String(data.quiet.to) : ''
            }
          : undefined
      }
      fields={[
        {
          name: 'inApp',
          label: t('notifications.prefs.inApp'),
          type: 'multiselect',
          full: true,
          hint: t('notifications.prefs.inAppHint'),
          options: options(true)
        },
        {
          name: 'email',
          label: t('notifications.prefs.email'),
          type: 'multiselect',
          full: true,
          hint: t('notifications.prefs.emailHint'),
          options: options(false)
        },
        {
          name: 'push',
          label: t('notifications.prefs.push'),
          type: 'multiselect',
          full: true,
          hint: t('notifications.prefs.pushHint'),
          options: options(false)
        },
        {
          name: 'digest',
          label: t('notifications.prefs.digest'),
          type: 'select',
          hint: t('notifications.prefs.digestHint'),
          options: digestModes.map((mode) => ({ value: mode, label: t(`notifications.prefs.digestMode.${mode}`) }))
        },
        {
          name: 'digestDay',
          label: t('notifications.prefs.digestDay'),
          type: 'select',
          showWhen: (v) => v.digest === 'weekly',
          options: weekdays.map((day) => ({ value: String(day), label: t(`notifications.prefs.weekday.${day}`) }))
        },
        {
          name: 'quietFrom',
          label: t('notifications.prefs.quietFrom'),
          type: 'select',
          hint: t('notifications.prefs.quietHint'),
          options: hours
        },
        { name: 'quietTo', label: t('notifications.prefs.quietTo'), type: 'select', options: hours }
      ]}
      onSubmit={(v) =>
        save.mutate(
          {
            inApp: v.inApp,
            email: v.email,
            push: v.push,
            digest: v.digest,
            digestDay: v.digest === 'weekly' ? Number(v.digestDay) : 1,
            quiet: v.quietFrom === '' ? null : { from: Number(v.quietFrom), to: Number(v.quietTo) }
          },
          {
            onSuccess: () => {
              toast.success(t('notifications.prefs.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    >
      <PushDevicesPanel />
    </FormDialog>
  );
}
