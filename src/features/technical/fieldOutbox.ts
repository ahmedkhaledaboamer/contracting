import { useEffect, useSyncExternalStore } from 'react';
import { withRequestContext } from '../../lib/api/requestContext';
import { onlineManager, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useFeature } from '../../hooks/useLookups';
import { usePermission } from '../../hooks/usePermission';
import type { RepositoryMethod } from '../../lib/api/contract';
import { useCommand, type CommandCallbacks, type OptimisticUpdate } from '../../lib/api/useCommand';
import { createOutbox, deviceStorage, type Outbox, type OutboxStorage } from '../../lib/offline/outbox';
import { procurementRepository } from '../procurement/repository';
import { projectsRepository } from '../projects/repository';
import { technicalRepository } from './repository';

/** NFR-06: the site updates a technician can make without signal; they are sent when the phone is back online. */
const runners = {
  moveTask: technicalRepository.moveTask,
  setCheckItem: technicalRepository.setCheckItem,
  addReport: technicalRepository.addReport,
  setAreaProgress: projectsRepository.setAreaProgress,
  confirmSiteReceipt: procurementRepository.confirmSiteReceipt
};
export type FieldOp = keyof typeof runners;

function runnerOf(op: string): RepositoryMethod<unknown, unknown> {
  const runner = (runners as unknown as Record<string, RepositoryMethod<unknown, unknown> | undefined>)[op];
  // An update this version no longer knows is refused, not retried forever.
  if (!runner) throw new Error('offline.unknown');
  return runner;
}

let storage: OutboxStorage | null = null;
const outboxes = new Map<string, Outbox>();

/** The signed-in user's outbox on this device (one per user, so a shared phone keeps each technician's own). */
export function outboxFor(userId: string): Outbox {
  storage ??= deviceStorage();
  let outbox = outboxes.get(userId);
  if (!outbox) {
    outbox = createOutbox(storage, `field:${userId}`, userId);
    outboxes.set(userId, outbox);
  }
  return outbox;
}

/** S-10: at sign-out the person's waiting updates leave the device (a shared phone never sends them as someone else). */
export async function clearOutboxFor(userId: string) {
  await outboxFor(userId).clear();
  outboxes.delete(userId);
}

/** Sends what waits in the outbox and refreshes what it changed; tells the technician how it went. */
export async function syncOutbox(outbox: Outbox, queryClient: QueryClient) {
  const result = await outbox.sync(async (entry) =>
    // T-46: the entry's own key, so an update sent twice (the answer was lost) is recorded once.
    // S-10: with when the record was read, so a change made since on the server is refused rather than overwritten.
    withRequestContext({ key: `outbox-${entry.id}`.padEnd(16, '0'), seenAt: entry.seenAt }, () =>
      runnerOf(entry.op)(entry.input)
    )
  );
  if (!result) return null;
  const keys = new Set(result.synced.flatMap((e) => runnerOf(e.op).invalidates));
  await Promise.all([...keys].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return result;
}

export function useFieldOutbox() {
  const { user } = usePermission();
  const outbox = outboxFor(user.id);
  const entries = useSyncExternalStore(outbox.subscribe, outbox.entries);
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline()
  );
  return { outbox, entries, online };
}

/** Mounted once in the app shell: sends waiting updates when the app opens online and whenever the signal returns. */
export function useOutboxSync() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { user } = usePermission();
  useEffect(() => {
    const outbox = outboxFor(user.id);
    const run = () => {
      if (!onlineManager.isOnline()) return;
      void syncOutbox(outbox, queryClient).then((result) => {
        if (!result) return;
        if (result.synced.length) toast.success(t('offline.synced', { n: result.synced.length }));
        if (result.failed.length) toast.error(t('offline.refused', { n: result.failed.length }));
      });
    };
    run();
    return onlineManager.subscribe((online) => online && run());
  }, [user.id, queryClient, t]);
}

/**
 * A site command that works offline: online it runs as usual; without signal the update is kept in the outbox, shown
 * at once through the command's optimistic updates, and sent later. Only while Settings › Features has offline field
 * work on (UX-01): otherwise it needs signal like any other command.
 */
export function useFieldCommand<I, O, V = I>(
  op: FieldOp,
  method: RepositoryMethod<I, O>,
  label: (value: V) => { key: string; params?: Record<string, string> },
  toInput?: (value: V) => I,
  options: { optimistic?: OptimisticUpdate<V, any>[] } = {} // eslint-disable-line @typescript-eslint/no-explicit-any
) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { outbox } = useFieldOutbox();
  const offlineOn = useFeature('offlineField');
  const command = useCommand(method, toInput, options);
  const mutate = (value: V, callbacks: CommandCallbacks<O, V> = {}) => {
    if (onlineManager.isOnline()) return command.mutate(value, callbacks);
    if (!offlineOn) return void toast.error(t('offline.off'));
    const { key, params } = label(value);
    outbox
      .add({ op, input: toInput ? toInput(value) : value, label: key, params })
      .then(() => {
        (options.optimistic ?? []).forEach((u) =>
          queryClient.setQueryData(u.key, (current: unknown) =>
            current === undefined ? current : u.update(current, value)
          )
        );
        toast.info(t('offline.queued'));
      })
      .catch(() => toast.error(t('offline.full')));
  };
  return { ...command, mutate };
}
