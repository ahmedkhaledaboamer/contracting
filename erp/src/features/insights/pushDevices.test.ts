import { beforeEach, describe, expect, it } from 'vitest';
import { digestDue, notificationPrefsOf, setNotificationPrefs } from './notificationPrefs';
import {
  MAX_PUSH_DEVICES,
  MOCK_VAPID_PUBLIC_KEY,
  pushDevicesOf,
  resetPushDevices,
  subscribePush,
  unsubscribePush
} from './pushDevices';
import { vapidKeyBytes } from './webPush';

const P256DH = 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const AUTH = 'tBHItJI5svbpez7KI4CCXg';
const sub = (endpoint = 'https://push.example.com/send/abc') => ({ endpoint, keys: { p256dh: P256DH, auth: AUTH } });

describe('INT-01 push devices (mock)', () => {
  beforeEach(() => resetPushDevices());

  it('keeps one row per browser, owned by whoever subscribed it last', () => {
    expect(() => subscribePush('emp-1', { ...sub(), endpoint: 'http://push.example.com/x' }, null)).toThrow(
      'notifications.push.blocked.endpoint'
    );
    expect(() =>
      subscribePush('emp-1', { endpoint: 'https://push.example.com/x', keys: { p256dh: 'x', auth: AUTH } }, null)
    ).toThrow('notifications.push.blocked.keys');
    const first = subscribePush('emp-1', sub(), 'Firefox on a test laptop');
    expect(subscribePush('emp-1', sub(), 'Firefox on a test laptop').id).toBe(first.id);
    expect(pushDevicesOf('emp-1').devices).toEqual([
      expect.objectContaining({ id: first.id, userAgent: 'Firefox on a test laptop' })
    ]);
    expect(pushDevicesOf('emp-1').publicKey).toBe(MOCK_VAPID_PUBLIC_KEY);

    subscribePush('emp-2', sub(), null);
    expect(pushDevicesOf('emp-1').devices).toHaveLength(0);
    expect(pushDevicesOf('emp-2').devices).toHaveLength(1);
  });

  it('removes only the caller’s own browser and keeps at most ten', () => {
    const mine = subscribePush('emp-1', sub(), null);
    expect(() => unsubscribePush('emp-2', mine.id)).toThrow('common.notFound');
    unsubscribePush('emp-1', mine.id);
    expect(pushDevicesOf('emp-1').devices).toHaveLength(0);

    for (let i = 0; i <= MAX_PUSH_DEVICES; i++)
      subscribePush('emp-1', sub(`https://push.example.com/send/${i}`), null, new Date(Date.UTC(2026, 11, 1, 0, i)));
    const kept = pushDevicesOf('emp-1').devices;
    expect(kept).toHaveLength(MAX_PUSH_DEVICES);
    // The one used longest ago went.
    expect(kept.some((d) => d.createdAt === '2026-12-01T00:00:00.000Z')).toBe(false);
  });

  it('turns the VAPID key into the 65 bytes PushManager takes', () => {
    const bytes = vapidKeyBytes(MOCK_VAPID_PUBLIC_KEY);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });
});

describe('INT-01 push kinds and the weekly digest (mock)', () => {
  const base = { inApp: ['approval' as const], email: [], quiet: null };

  it('stores the kinds pushed, keeps them when left out, and checks the digest', () => {
    expect(notificationPrefsOf('emp-9')).toMatchObject({
      push: ['approval', 'overdue', 'sla'],
      digest: 'off',
      digestDay: 1
    });
    setNotificationPrefs('emp-9', { ...base, push: ['lead', 'approval'], digest: 'weekly', digestDay: 4 });
    expect(notificationPrefsOf('emp-9')).toMatchObject({ push: ['approval', 'lead'], digest: 'weekly', digestDay: 4 });
    setNotificationPrefs('emp-9', { ...base, digest: true });
    expect(notificationPrefsOf('emp-9')).toMatchObject({ push: ['approval', 'lead'], digest: 'daily', digestDay: 1 });
    expect(() => setNotificationPrefs('emp-9', { ...base, digest: 'weekly', digestDay: 8 })).toThrow(
      'notifications.prefs.blocked.digest'
    );
    expect(() => setNotificationPrefs('emp-9', { ...base, push: ['nope' as never] })).toThrow(
      'notifications.prefs.blocked.type'
    );
  });

  it('sends a weekly digest only on its weekday', () => {
    expect(digestDue({ digest: 'weekly', digestDay: 4 }, 4)).toBe(true);
    expect(digestDue({ digest: 'weekly', digestDay: 4 }, 2)).toBe(false);
    expect(digestDue({ digest: 'daily', digestDay: 1 }, 2)).toBe(true);
    expect(digestDue({ digest: 'off', digestDay: 1 }, 1)).toBe(false);
  });
});
