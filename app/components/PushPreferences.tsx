'use client';
import { useState } from 'react';
import { getAuth } from 'firebase/auth';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
export default function PushPreferences() {
  const [status,setStatus] = useState('');
  async function enable(marketing:boolean) {
    try {
      const user = getAuth().currentUser;
      if (!user) throw new Error('Please sign in first.');
      if (!('Notification' in window) || !(await isSupported())) throw new Error('Web push is not supported here. Native Android setup is separate.');
      if (marketing && await Notification.requestPermission() !== 'granted') throw new Error('Notification permission was not granted.');
      const key = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
      if (!key) throw new Error('Push is not configured yet.');
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {scope:'/push/'});
      const token = await getToken(getMessaging(), {vapidKey:key, serviceWorkerRegistration:registration});
      if (!token) throw new Error('No device token available.');
      const res = await fetch('/api/push/register',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify({token,marketing})});
      if (!res.ok) throw new Error('Could not save preferences.');
      setStatus(marketing?'Promotions enabled.':'Promotions disabled.');
    } catch(e) { setStatus(e instanceof Error?e.message:'Setup failed'); }
  }
  return <section className="p-4 space-y-3"><h1>Notification preferences</h1><p>Choose whether to receive OGas news, greetings and promotions.</p><button onClick={()=>enable(true)}>Enable announcements</button> <button onClick={()=>enable(false)}>Disable announcements</button><p role="status">{status}</p></section>;
}
