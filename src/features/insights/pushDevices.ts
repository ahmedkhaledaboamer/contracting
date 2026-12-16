/*
 * INT-01: Web Push. The browsers each person turned push on in (one per push-service endpoint), as the backend's
 * Workspace PushService keeps them. The mock records them only: nothing is pushed.
 */

/** A browser with push on, as listed (never its endpoint or keys). */
export interface PushDevice {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

/** The VAPID public key browsers subscribe with (null: push is not set up on the server) and the caller's browsers. */
export interface PushDevices {
  publicKey: string | null;
  devices: PushDevice[];
}

/** `PushSubscription.toJSON()`: what a browser gives to subscribe. */
export interface PushSubscriptionInput {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

/** Browsers kept per person; a new one replaces the one used longest ago. */
export const MAX_PUSH_DEVICES = 10;

/**
 * The mock's VAPID public key (a P-256 public key, base64url, made for the mock only; its private key was not kept).
 * The real one comes from the server's VAPID_PUBLIC_KEY.
 */
export const MOCK_VAPID_PUBLIC_KEY =
  'BF8XmCSXy_EskxEVCxYILVCHP1W07VtUhuV59HHqYYnJBN8xm6cit5E8pKC9EGT7sGof0lGTv8EuAOCUob1xDAA';

interface Row extends PushDevice {
  userId: string;
  endpoint: string;
}

let rows: Row[] = [];
let seq = 0;

const isB64 = (v: unknown, min: number, max: number) =>
  typeof v === 'string' && /^[A-Za-z0-9_-]+={0,2}$/.test(v) && v.length >= min && v.length <= max;

const listed = ({ id, userAgent, createdAt, lastUsedAt }: Row): PushDevice => ({
  id,
  userAgent,
  createdAt,
  lastUsedAt
});

export const pushDevicesOf = (userId: string, publicKey: string | null = MOCK_VAPID_PUBLIC_KEY): PushDevices => ({
  publicKey,
  devices: rows
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(listed)
});

/** Keeps this browser for the person. The same browser again (or after someone else signed in on it) is the same row, now theirs. */
export function subscribePush(
  userId: string,
  input: PushSubscriptionInput,
  userAgent: string | null,
  now = new Date()
): PushDevice {
  const { endpoint } = input;
  const https = () => {
    try {
      return new URL(endpoint as string).protocol === 'https:';
    } catch {
      return false;
    }
  };
  if (typeof endpoint !== 'string' || endpoint.length > 2000 || !https())
    throw new Error('notifications.push.blocked.endpoint');
  if (!isB64(input.keys?.p256dh, 80, 100) || !isB64(input.keys?.auth, 16, 30))
    throw new Error('notifications.push.blocked.keys');
  const at = now.toISOString();
  const existing = rows.find((r) => r.endpoint === endpoint);
  const row: Row = existing
    ? { ...existing, userId, userAgent: userAgent?.slice(0, 255) ?? null, lastUsedAt: at }
    : {
        id: `psh-${(++seq).toString(36).padStart(4, '0')}`,
        userId,
        endpoint: endpoint as string,
        userAgent: userAgent?.slice(0, 255) ?? null,
        createdAt: at,
        lastUsedAt: at
      };
  rows = [...rows.filter((r) => r.id !== row.id), row];
  const used = (r: Row) => r.lastUsedAt ?? r.createdAt;
  const older = rows
    .filter((r) => r.userId === userId)
    .sort((a, b) => used(b).localeCompare(used(a)) || b.id.localeCompare(a.id))
    .slice(MAX_PUSH_DEVICES)
    .map((r) => r.id);
  rows = rows.filter((r) => !older.includes(r.id));
  return listed(row);
}

/** Removes one of the person's own browsers; someone else's is not found. */
export function unsubscribePush(userId: string, id: string) {
  const before = rows.length;
  rows = rows.filter((r) => !(r.id === id && r.userId === userId));
  if (rows.length === before) throw new Error('common.notFound');
}

/** Tests only. */
export const resetPushDevices = () => {
  rows = [];
  seq = 0;
};
