import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CloudOffIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { useFeature } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { syncOutbox, useFieldOutbox } from '../fieldOutbox';

/**
 * NFR-06: on the field page, whether the phone is offline and the site updates waiting to be sent. An update the
 * server refused on sync shows why, until the technician discards it.
 */
export function OfflineBar() {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const { outbox, entries, online } = useFieldOutbox();
  const offlineOn = useFeature('offlineField');
  const [syncing, setSyncing] = useState(false);
  // With offline field work off (Settings › Features) nothing new is kept: shown only to send what is left.
  if ((online || !offlineOn) && entries.length === 0) return null;
  const waiting = entries.filter((e) => !e.error).length;

  const sync = () => {
    setSyncing(true);
    void syncOutbox(outbox, queryClient)
      .then((result) => {
        if (result?.synced.length) toast.success(t('offline.synced', { n: result.synced.length }));
        if (result?.failed.length) toast.error(t('offline.refused', { n: result.failed.length }));
      })
      .finally(() => setSyncing(false));
  };

  return (
    <Card className="space-y-2 p-4" role="status">
      <div className="flex items-center gap-2">
        <CloudOffIcon className={online ? 'size-5 text-fg-subtle' : 'size-5 text-warning'} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">{online ? t('offline.pendingTitle') : t('offline.title')}</p>
          <p className="text-xs text-fg-subtle">
            {waiting ? t('offline.waiting', { n: f.number(waiting) }) : t('offline.hint')}
          </p>
        </div>
        {waiting > 0 && (
          <Button
            size="xs"
            variant="secondary"
            icon={<RefreshCwIcon />}
            loading={syncing}
            disabledReason={online ? undefined : t('offline.noSignal')}
            onClick={sync}
          >
            {t('offline.syncNow')}
          </Button>
        )}
      </div>
      {entries.length > 0 && (
        <ul className="divide-y divide-line text-[13px]">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{t(e.label, e.params)}</span>
                <span className={e.error ? 'block text-xs text-danger' : 'block text-xs text-fg-subtle'}>
                  {e.error
                    ? t('offline.refusedBecause', { reason: t(e.error) })
                    : `${f.date(e.queuedAt)} · ${f.time(e.queuedAt)}`}
                </span>
              </span>
              {e.error && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t('offline.discard')}
                  onClick={() => void outbox.discard(e.id)}
                >
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
