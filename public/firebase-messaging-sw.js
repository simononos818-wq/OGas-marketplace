importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

const configReady = fetch('/api/firebase-messaging-config')
  .then((response) => {
    if (!response.ok) throw new Error('Firebase messaging config unavailable');
    return response.json();
  })
  .then((config) => {
    if (!config.apiKey || !config.projectId || !config.messagingSenderId || !config.appId) {
      throw new Error('Firebase messaging config is incomplete');
    }
    firebase.initializeApp(config);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const data = payload.data || {};
      const notification = payload.notification || {};
      const orderId = data.orderId || '';
      return self.registration.showNotification(
        notification.title || data.title || 'New OGas order',
        {
          body: notification.body || data.body || 'A customer has placed an order. Tap to respond.',
          icon: '/ogas-icon.svg',
          badge: '/ogas-icon.svg',
          tag: orderId ? 'ogas-order-' + orderId : 'ogas-order-alert',
          renotify: true,
          requireInteraction: true,
          vibrate: [500, 200, 500, 200, 800],
          data: { orderId, url: data.url || '/seller/dashboard' },
          actions: [{ action: 'open', title: 'Open order' }],
        }
      );
    });
  })
  .catch((error) => console.error('OGas background notifications unavailable:', error));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || '/seller/dashboard', self.location.origin);
  if (data.orderId) target.searchParams.set('order', data.orderId);
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        existing.navigate(target.href);
        return existing.focus();
      }
      return clients.openWindow(target.href);
    })
  );
});

self.addEventListener('push', (event) => {
  event.waitUntil(configReady.then(() => undefined));
});
