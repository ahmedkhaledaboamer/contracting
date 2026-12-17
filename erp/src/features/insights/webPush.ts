/*
 * INT-01: turning Web Push on and off in this browser. The service worker (public/sw.js) shows what is pushed while
 * the app is closed; the server (or the mock) keeps the subscription. Browsers without push, or where the person
 * blocked notifications, say so instead of failing.
 */

export type PushSupport = 'supported' | 'unsupported' | 'denied';

/** This browser's row id on the server, to mark it in the list and to remove it when push is turned off here. */
const DEVICE_KEY = 'hh.pushDevice';

export function pushSupport(): PushSupport {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  )
    return 'unsupported';
  return Notification.permission === 'denied' ? 'denied' : 'supported';
}

/** A VAPID public key (base64url) as the bytes PushManager.subscribe takes. */
export function vapidKeyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + '='.repeat((4 - (key.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * The page's service worker. With the mock on, it is the mock's worker (sw.js?mock=1, which also handles push); a
 * second registration on the same scope would replace it, so an existing one is always used.
 */
async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  return navigator.serviceWorker.ready;
}

/** Asks for permission and subscribes this browser. Throws `notifications.push.denied` / `.unsupported`. */
export async function enablePush(publicKey: string): Promise<PushSubscriptionJSON> {
  if (pushSupport() === 'unsupported') throw new Error('notifications.push.unsupported');
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('notifications.push.denied');
  const reg = await registration();
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(publicKey) }));
  return subscription.toJSON();
}

/** Unsubscribes this browser (the server row is removed by the caller). */
export async function disablePush(): Promise<void> {
  if (pushSupport() === 'unsupported') return;
  const reg = await navigator.serviceWorker.getRegistration();
  const subscription = await reg?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}

export const thisDeviceId = (): string | null => {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
};

export const rememberThisDevice = (id: string | null) => {
  try {
    if (id) localStorage.setItem(DEVICE_KEY, id);
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    // Private mode: the list just does not mark this browser.
  }
};
