'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { ArrowRight, BellRing, X } from 'lucide-react';
import { useAuth } from '@/app/hooks/useAuth';
import { db } from '@/lib/firebase';

const CAMPAIGN_ID = 'seller-reactivation-dec-2026-v1';

export default function SellerReactivationNotice() {
  const { user } = useAuth();
  const router = useRouter();
  const [notice, setNotice] = useState<{ title: string; body: string; route?: string } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!user?.uid) {
      setNotice(null);
      return;
    }
    const noticesQuery = query(collection(db, 'notifications'), where('userId', '==', user.uid));
    return onSnapshot(noticesQuery, (snapshot) => {
      const match = snapshot.docs
        .map((item) => item.data())
        .find((data) => data.type === 'seller_reactivation' && data.campaignId === CAMPAIGN_ID && data.read !== true);
      if (!match) {
        setNotice(null);
        return;
      }
      setNotice({
        title: String(match.title || 'Continue your OGas seller registration'),
        body: String(match.body || 'Your OGas seller registration is waiting. Continue where you left off.'),
        route: typeof match.route === 'string' ? match.route : '/seller/register',
      });
      setDismissed(false);
    }, (error) => console.warn('Seller reactivation notice unavailable:', error));
  }, [user?.uid]);

  if (!notice || dismissed) return null;

  return (
    <aside className="fixed top-3 left-3 right-3 z-[100] mx-auto max-w-xl rounded-2xl border border-[#b9e7cc] bg-white p-4 text-[#16305e] shadow-2xl" role="status" aria-live="polite">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf8f0] text-[#087a3d]">
          <BellRing size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">{notice.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{notice.body}</p>
          <button
            type="button"
            onClick={() => router.push(notice.route || '/seller/register')}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#12a5b0] px-4 py-2.5 text-xs font-extrabold text-white"
          >
            Continue registration <ArrowRight size={14} />
          </button>
        </div>
        <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss notice" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
          <X size={18} />
        </button>
      </div>
    </aside>
  );
}
