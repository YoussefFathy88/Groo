// Groo service worker: web push only (morning reminder + task reminders). No caching, no offline mode.
// Payload from supabase/functions/send-reminders: { title, body, url, tag, lang }.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const lang = data.lang === 'en' ? 'en' : 'ar';
  const title = data.title || 'Groo';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || 'groo-daily-reminder',
      lang,
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      icon: '/favicon-192.png',
      badge: '/favicon-48.png',
      // Same-site paths only ("/x", never "//other.site").
      data: { url: typeof data.url === 'string' && /^\/(?!\/)/.test(data.url) ? data.url : '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          await client.focus();
          if ('navigate' in client) await client.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
