import { isApiError } from '../api/errors';

/**
 * NFR-06: the offline outbox. A technician on site without signal keeps working: each work-order update is kept on
 * the phone (in IndexedDB, so photos fit) and sent in the order it was made once the connection is back. An update
 * the server refuses on sync (the task was reassigned, the checklist closed…) stays in the list with the reason until
 * the technician discards it; nothing is dropped silently.
 */
export interface OutboxEntry {
  id: string;
  /** The repository write to replay, e.g. 'moveTask'. */
  op: string;
  input: unknown;
  /** What the technician did, for the list: a translation key and its values. */
  label: string;
  params?: Record<string, string>;
  queuedAt: string;
  /** The server's reason (a translation key) when it refused the update on sync. */
  error?: string;
  /** S-10: who made it; it is only ever sent as that person. */
  userId?: string;
  /** S-10: when the record was read (epoch ms), sent as X-Seen-At so a change made since is refused, not overwritten. */
  seenAt?: number;
}

/** S-10: an update older than this is not sent any more (the work moved on); it stays listed to be discarded. */
export const OUTBOX_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface OutboxStorage {
  load(key: string): Promise<OutboxEntry[]>;
  save(key: string, entries: OutboxEntry[]): Promise<void>;
}

/** A failure that means the request never reached the server: keep the update and try again later. */
export const isOfflineError = (error: unknown) => isApiError(error) && error.kind === 'network';

export interface ReplayResult {
  synced: OutboxEntry[];
  failed: OutboxEntry[];
  /** What stays in the outbox: refused updates and, when the connection dropped again, those not yet tried. */
  remaining: OutboxEntry[];
}

/** Replays the updates in the order they were made; stops at the first that cannot reach the server. */
export async function replay(
  entries: OutboxEntry[],
  run: (entry: OutboxEntry) => Promise<unknown>,
  { userId, now = Date.now() }: { userId?: string; now?: number } = {}
): Promise<ReplayResult> {
  const result: ReplayResult = { synced: [], failed: [], remaining: [] };
  let offline = false;
  for (const entry of entries) {
    if (offline || entry.error) {
      result.remaining.push(entry);
      continue;
    }
    // S-10: never sent as somebody else, never once it is too old.
    const held =
      userId !== undefined && entry.userId !== undefined && entry.userId !== userId
        ? 'offline.otherUser'
        : now - Date.parse(entry.queuedAt) > OUTBOX_MAX_AGE_MS
          ? 'offline.expired'
          : null;
    if (held) {
      const kept = { ...entry, error: held };
      result.failed.push(kept);
      result.remaining.push(kept);
      continue;
    }
    try {
      await run(entry);
      result.synced.push(entry);
    } catch (error) {
      if (isOfflineError(error)) {
        offline = true;
        result.remaining.push(entry);
      } else {
        const refused = { ...entry, error: error instanceof Error && error.message ? error.message : 'common.error' };
        result.failed.push(refused);
        result.remaining.push(refused);
      }
    }
  }
  return result;
}

export interface Outbox {
  entries: () => OutboxEntry[];
  ready: () => Promise<void>;
  add: (entry: Omit<OutboxEntry, 'id' | 'queuedAt'>) => Promise<OutboxEntry>;
  discard: (id: string) => Promise<void>;
  sync: (run: (entry: OutboxEntry) => Promise<unknown>) => Promise<ReplayResult | null>;
  /** S-10: everything waiting is removed (sign-out). */
  clear: () => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

/** One user's outbox on this device. */
export function createOutbox(storage: OutboxStorage, key: string, userId?: string): Outbox {
  let entries: OutboxEntry[] = [];
  let syncing: Promise<ReplayResult | null> | null = null;
  const listeners = new Set<() => void>();
  const loaded = storage.load(key).then(
    (saved) => {
      // Anything added before the saved list loaded goes after it.
      entries = [...saved, ...entries];
      listeners.forEach((l) => l());
    },
    () => undefined
  );
  const commit = async (next: OutboxEntry[]) => {
    entries = next;
    listeners.forEach((l) => l());
    await storage.save(key, entries);
  };
  let serial = 0;
  return {
    entries: () => entries,
    ready: () => loaded,
    add: async (entry) => {
      const added = {
        seenAt: Date.now(),
        ...entry,
        userId,
        id: `${Date.now().toString(36)}-${(serial += 1)}`,
        queuedAt: new Date().toISOString()
      };
      await commit([...entries, added]);
      return added;
    },
    discard: async (id) => commit(entries.filter((e) => e.id !== id)),
    clear: async () => {
      await loaded;
      await commit([]);
    },
    sync: (run) => {
      // One sync at a time: a second call while one runs waits for it.
      syncing ??= (async () => {
        await loaded;
        if (!entries.some((e) => !e.error)) return null;
        const sent = entries;
        const result = await replay(sent, run, { userId });
        // Keep what was added while syncing.
        await commit([...result.remaining, ...entries.filter((e) => !sent.includes(e))]);
        return result;
      })().finally(() => {
        syncing = null;
      });
      return syncing;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

const DB = 'hh-offline';
const STORE = 'outbox';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}

/** IndexedDB on the device (room for photos); memory only where the browser has none. */
export function deviceStorage(): OutboxStorage {
  if (typeof indexedDB === 'undefined') return memoryStorage();
  const db = openDb();
  const run = <T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T>) =>
    db.then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const request = body(d.transaction(STORE, mode).objectStore(STORE));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error ?? new Error('indexedDB'));
        })
    );
  return {
    load: async (key) => ((await run('readonly', (s) => s.get(key))) as OutboxEntry[] | undefined) ?? [],
    save: async (key, entries) => {
      await run('readwrite', (s) => s.put(entries, key));
    }
  };
}

export function memoryStorage(): OutboxStorage {
  const saved = new Map<string, OutboxEntry[]>();
  return {
    load: async (key) => saved.get(key) ?? [],
    save: async (key, entries) => {
      saved.set(key, entries);
    }
  };
}
