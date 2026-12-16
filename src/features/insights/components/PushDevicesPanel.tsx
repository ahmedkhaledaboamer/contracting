import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BellRingIcon, MonitorSmartphoneIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { pushDeviceKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { insightsRepository } from '../repository';
import { disablePush, enablePush, pushSupport, rememberThisDevice, thisDeviceId } from '../webPush';

/**
 * INT-01: push on this browser, and the person's browsers with push on (each can be removed). A browser without push,
 * or where notifications are blocked, says so.
 */
export function PushDevicesPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const [support, setSupport] = useState(pushSupport);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(thisDeviceId);
  const { data } = useQuery({
    queryKey: pushDeviceKeys.list(),
    queryFn: ({ signal }) => insightsRepository.pushDevices(undefined, signal)
  });
  const subscribe = useCommand(insightsRepository.subscribePush);
  const remove = useCommand(insightsRepository.unsubscribePush);
  const devices = data?.devices ?? [];
  const onHere = mine !== null && devices.some((d) => d.id === mine);

  const turnOn = async () => {
    if (!data?.publicKey) return;
    setBusy(true);
    try {
      const subscription = await enablePush(data.publicKey);
      const device = await subscribe.mutateAsync(subscription);
      rememberThisDevice(device.id);
      setMine(device.id);
      toast.success(t('notifications.push.enabled'));
    } catch (error) {
      const key = error instanceof Error ? error.message : '';
      if (key === 'notifications.push.denied') setSupport(pushSupport());
      toast.error(key.startsWith('notifications.push.') ? t(key) : errorText(t, error));
    } finally {
      setBusy(false);
    }
  };

  const drop = async (id: string) => {
    setBusy(true);
    try {
      if (id === mine) {
        await disablePush();
        rememberThisDevice(null);
        setMine(null);
      }
      await remove.mutateAsync({ id });
      toast.success(t('notifications.push.removed'));
    } catch (error) {
      toast.error(errorText(t, error));
    } finally {
      setBusy(false);
    }
  };

  const note =
    support === 'unsupported'
      ? t('notifications.push.unsupported')
      : support === 'denied'
        ? t('notifications.push.denied')
        : data && !data.publicKey
          ? t('notifications.push.notSetUp')
          : null;

  return (
    <section className="space-y-2 rounded-lg border border-line p-3" aria-labelledby="push-devices-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="push-devices-title" className="text-sm font-medium text-fg">
            {t('notifications.push.title')}
          </h3>
          <p className="text-xs text-fg-muted">{note ?? t('notifications.push.hint')}</p>
        </div>
        {!note &&
          (onHere ? (
            <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => mine && void drop(mine)}>
              {t('notifications.push.disable')}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="soft"
              icon={<BellRingIcon className="h-4 w-4" />}
              loading={busy}
              disabled={!data}
              onClick={() => void turnOn()}
            >
              {t('notifications.push.enable')}
            </Button>
          ))}
      </div>
      {devices.length > 0 && (
        <ul className="divide-y divide-line" aria-label={t('notifications.push.devices')}>
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-2 py-1.5 text-xs">
              <MonitorSmartphoneIcon className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="min-w-0 flex-1 truncate" title={d.userAgent ?? undefined}>
                {d.userAgent ?? t('notifications.push.unknownBrowser')}
                {d.id === mine && <span className="ms-1 text-accent">({t('notifications.push.thisDevice')})</span>}
              </span>
              <span className="text-fg-muted">{t('notifications.push.added', { date: f.date(d.createdAt) })}</span>
              <Button
                type="button"
                size="iconSm"
                variant="ghost"
                aria-label={t('notifications.push.remove')}
                disabled={busy}
                onClick={() => void drop(d.id)}
              >
                <Trash2Icon className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
