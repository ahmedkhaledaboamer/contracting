/* eslint-disable */
/*
 * INT-01: the app's service worker. Shows what the server pushes while the app is closed, and opens its page when
 * the notification is clicked (a page of this app only). With the in-browser mock on it is registered as
 * sw.js?mock=1 and also runs the mock's worker: one scope holds one service worker.
 */
if (new URL(self.location.href).searchParams.get('mock') === '1') {
  importScripts('./mockServiceWorker.js');
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const lang = (self.navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const text = (v) => (v && typeof v === 'object' ? v[lang] || v.en || '' : typeof v === 'string' ? v : '');
  const title = text(data.title) || 'Apexaora ERP';
  const link =
    typeof data.link === 'string' && data.link.startsWith('/') && !data.link.startsWith('//') ? data.link : '/';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: text(data.body),
      tag: typeof data.tag === 'string' ? data.tag : undefined,
      icon: '/icon-192.png',
      badge: '/favicon-32.png',
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      lang,
      data: { link }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.link) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.location.origin));
      if (open)
        return open
          .focus()
          .then(() => open.navigate(url))
          .catch(() => self.clients.openWindow(url));
      return self.clients.openWindow(url);
    })
  );
});
