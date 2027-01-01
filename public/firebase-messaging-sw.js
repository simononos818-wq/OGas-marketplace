importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');
importScripts('/api/push/config');
firebase.initializeApp(self.OGAS_FIREBASE_CONFIG);
const messaging = firebase.messaging();
// Notification payloads are displayed automatically by FCM in the background.
messaging.onBackgroundMessage(() => {});
self.addEventListener('notificationclick', event => {
  const data = event.notification.data || {};
  // Let the Firebase SDK handle its own notification clicks.
  if (data.FCM_MSG) return;
  event.notification.close();
  event.waitUntil(clients.openWindow('/'));
});
