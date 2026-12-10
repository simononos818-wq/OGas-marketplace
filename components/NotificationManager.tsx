'use client';

import { useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useAuth } from '@/app/hooks/useAuth';
import { db } from '@/lib/firebase';
import { registerForNotifications } from '@/lib/notifications';

export default function NotificationManager() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    getDoc(doc(db, 'sellers', user.uid))
      .then((seller) => {
        // Seller devices register against sellers/{uid}; buyers use userTokens/{uid}.
        // This avoids stale duplicate seller pushes from the older shared token path.
        if (active && !seller.exists()) void registerForNotifications(user.uid);
      })
      .catch((error) => console.warn('Notification role check skipped:', error));
    return () => { active = false; };
  }, [user?.uid]);

  return null;
}
