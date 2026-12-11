'use client';

import { useEffect, useState } from 'react';
import { arrayUnion, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { Bell, BellRing, AlertTriangle, Loader2 } from 'lucide-react';
import app, { db } from '@/lib/firebase';

type State = 'checking' | 'enabled' | 'needs-setup' | 'denied' | 'unsupported' | 'error';

export default function SellerNotificationSetup({ sellerId }: { sellerId: string }) {
  const [state, setState] = useState<State>('checking');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setState('unsupported');
      return;
    }
    setState(Notification.permission === 'denied' ? 'denied' : 'needs-setup');
  }, []);

  const enable = async () => {
    setBusy(true);
    setMessage('');
    try {
      if (!(await isSupported())) {
        setState('unsupported');
        setMessage('This browser does not support push alerts. Keep Seller Studio open to receive live updates.');
        return;
      }
      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
      if (!vapidKey) throw new Error('Push notification configuration is missing. Contact OGas support.');

      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'needs-setup');
        setMessage('Allow notifications in your browser or device settings, then try again.');
        return;
      }

      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const token = await getToken(getMessaging(app), {
        vapidKey,
        serviceWorkerRegistration: registration,
      });
      if (!token) throw new Error('Your device did not provide a push token. Please try again.');

      await setDoc(doc(db, 'sellers', sellerId), {
        fcmToken: token,
        fcmTokens: arrayUnion(token),
        notificationsEnabled: true,
        notificationUpdatedAt: new Date(),
      }, { merge: true });
      // Remove the old shared token record so the legacy create-order trigger
      // cannot send a second, premature seller alert to this same device.
      await deleteDoc(doc(db, 'userTokens', sellerId)).catch(() => {});

      setState('enabled');
      setMessage('This device is registered for order alerts. Keep browser notifications enabled.');
    } catch (error) {
      console.error('Seller notification setup failed:', error);
      setState('error');
      setMessage(error instanceof Error ? error.message : 'Could not enable order alerts.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'checking') return null;
  return (
    <section className="mx-4 mt-3 rounded-2xl p-3.5" style={{
      background: state === 'enabled' ? '#eaf8f0' : '#fff7e8',
      border: '1px solid ' + (state === 'enabled' ? '#b9e7cc' : '#f1d79f'),
    }} aria-live="polite">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: state === 'enabled' ? '#d3f1df' : '#ffedc6' }}>
          {state === 'enabled' ? <BellRing size={20} color="#087a3d" /> : <AlertTriangle size={20} color="#9a6812" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-extrabold text-sm" style={{ color: '#16305e' }}>
            {state === 'enabled' ? 'Order alerts enabled on this device' : 'Protect your store from missed orders'}
          </p>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: '#596579' }}>
            {message || (state === 'denied'
              ? 'Notifications are blocked. Allow them in your browser or device settings.'
              : state === 'unsupported'
                ? 'This browser cannot receive push alerts. Keep Seller Studio open for live updates.'
                : 'Enable persistent, high-priority alerts so you can respond when OGas is not in the foreground.')}
          </p>
          {state !== 'enabled' && state !== 'unsupported' && (
            <button type="button" onClick={enable} disabled={busy}
              className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
              style={{ background: '#16305e' }}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
              {busy ? 'Activating alerts…' : 'Enable order alerts'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
