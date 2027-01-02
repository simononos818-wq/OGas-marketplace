'use client';

import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import app, { db } from '@/lib/firebase';

const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

// This global registration helper must never open a permission prompt by itself.
// Permission prompts are initiated from the seller's explicit Enable Alerts click.
export async function registerForNotifications(uid: string): Promise<void> {
  try {
    if (!VAPID_KEY || !(await isSupported())) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(app), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (!token) return;

    await setDoc(doc(db, 'userTokens', uid), {
      tokens: arrayUnion(token),
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  } catch (err) {
    console.warn('Notification registration skipped:', err);
  }
}
