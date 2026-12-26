'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Clock3, ShieldCheck, WalletCards, RefreshCw, ChevronLeft, Store } from 'lucide-react';
import { useAuthContext } from '../context/AuthContext';
import { authHeaders } from '@/lib/client-auth';

type WalletAccount = {
  availableKobo: number;
  pendingKobo: number;
  reservedKobo: number;
  currency: 'NGN';
  status: 'active' | 'restricted';
};

type WalletTransaction = {
  id: string;
  eventType: string;
  amountKobo: number;
  currency: 'NGN';
  status: string;
  createdAt: string | null;
};

type WalletResponse = {
  success: boolean;
  mode: 'preview';
  fundingEnabled: false;
  spendingEnabled: false;
  withdrawalsEnabled: false;
  customer: WalletAccount;
  seller: WalletAccount | null;
  transactions: WalletTransaction[];
  historyUnavailable: boolean;
  gasPoints: number;
  message?: string;
};

const NAVY = '#16305e';
const TEAL = '#12a5b0';
const PRESETS = [1000, 2000, 5000, 10000];
const naira = (kobo: number) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', maximumFractionDigits: 2,
}).format(kobo / 100);

function labelEvent(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function WalletPage() {
  const { user, loading: authLoading } = useAuthContext();
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');

  const loadWallet = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const headers = await authHeaders();
      const response = await fetch('/api/wallet/summary', { headers, cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not load wallet');
      setData(result as WalletResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load wallet');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) void loadWallet();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadWallet]);

  if (authLoading || loading) {
    return <div className="min-h-screen bg-[#f4f6f8] flex items-center justify-center text-sm font-bold text-[#16305e]">Loading your OGas Wallet…</div>;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f4f6f8] p-6 flex items-center justify-center">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-sm">
          <WalletCards size={38} className="mx-auto mb-3" color={TEAL} />
          <h1 className="text-xl font-black text-[#16305e]">Your OGas Wallet</h1>
          <p className="mt-2 text-sm text-slate-500">Sign in to view your buyer and seller wallet accounts.</p>
          <Link href="/login" className="mt-5 block rounded-xl bg-[#16305e] py-3 font-bold text-white">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f8] pb-28" style={{ maxWidth: 520, margin: '0 auto' }}>
      <header className="bg-[#16305e] px-4 pt-5 pb-7 text-white">
        <Link href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-100"><ChevronLeft size={16} /> Back to OGas</Link>
        <div className="mt-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10"><WalletCards size={25} color="#54d6cf" /></div>
          <div><p className="text-xs font-semibold text-blue-200">OGAS MARKETPLACE</p><h1 className="text-2xl font-black">My Wallet</h1></div>
          <button onClick={() => void loadWallet()} aria-label="Refresh wallet" className="ml-auto rounded-xl bg-white/10 p-2"><RefreshCw size={17} /></button>
        </div>
        <p className="mt-3 max-w-sm text-xs leading-relaxed text-blue-100">Your buyer funds and seller earnings are kept in separate account records.</p>
      </header>

      <main className="-mt-3 space-y-4 px-3">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <div className="flex items-center gap-2 text-xs font-extrabold"><Clock3 size={15} /> Wallet preview — money movement is not enabled</div>
          <p className="mt-1 text-[11px] leading-relaxed">We are completing licensed payment-partner and compliance arrangements. You cannot add money, pay with wallet funds or withdraw from this screen yet. Your existing OGas payment options are unchanged.</p>
        </div>

        {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2"><div className="rounded-xl bg-blue-50 p-2"><WalletCards size={19} color={NAVY} /></div><div><h2 className="font-extrabold text-[#16305e]">Buyer wallet</h2><p className="text-[10px] text-slate-400">For eligible OGas purchases and refunds</p></div></div>
          <p className="mt-5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Available balance</p>
          <p className="mt-1 text-3xl font-black tracking-tight text-[#16305e]">{naira(data?.customer.availableKobo || 0)}</p>
          <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">Reserved</span><span className="text-sm font-bold text-slate-700">{naira(data?.customer.reservedKobo || 0)}</span></div>
          <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-slate-500"><ShieldCheck size={14} color={TEAL} /> Account secured; funding and spending are currently disabled.</div>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-extrabold text-[#16305e]">Add money</h2>
          <label htmlFor="amount" className="mt-3 block text-xs font-semibold text-slate-500">Amount to add (₦)</label>
          <input
            id="amount"
            inputMode="numeric"
            placeholder="0"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/\\D/g, '').slice(0, 7))}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-2xl font-black text-[#16305e]"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={amount === String(value)}
                onClick={() => setAmount(String(value))}
                className={`rounded-full border px-4 py-2 text-sm font-bold ${amount === String(value) ? 'border-[#16305e] bg-[#16305e] text-white' : 'border-slate-200 text-slate-700'}`}
              >
                ₦{value.toLocaleString('en-NG')}
              </button>
            ))}
          </div>
          <button type="button" disabled className="mt-4 w-full cursor-not-allowed rounded-xl bg-slate-200 py-3 font-bold text-slate-500">Add money: coming soon</button>
        </section>

        <section className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm">
          <div><h2 className="font-extrabold text-[#16305e]">Gas Points</h2><p className="text-[10px] text-slate-400">Rewards, separate from your cash balance</p></div>
          <p className="text-2xl font-black text-[#12a5b0]">{data ? data.gasPoints.toLocaleString('en-NG') : '—'}</p>
        </section>

        {data?.seller && (
          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2"><div className="rounded-xl bg-teal-50 p-2"><Store size={19} color={TEAL} /></div><div><h2 className="font-extrabold text-[#16305e]">Seller earnings wallet</h2><p className="text-[10px] text-slate-400">Marketplace proceeds from completed orders</p></div></div>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Available seller proceeds</p>
            <p className="mt-1 text-3xl font-black tracking-tight text-[#16305e]">{naira(data.seller.availableKobo)}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] text-amber-700">Pending clearance</p><p className="mt-1 text-sm font-extrabold text-amber-900">{naira(data.seller.pendingKobo)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Reserved</p><p className="mt-1 text-sm font-extrabold text-slate-800">{naira(data.seller.reservedKobo)}</p></div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-slate-500">Withdrawals will be enabled only after seller payout controls and the licensed payout partner are approved.</p>
          </section>
        )}

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold text-[#16305e]">Recent wallet activity</h2><span className="text-[10px] text-slate-400">Latest 25</span></div>
          {data?.historyUnavailable ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">History is unavailable right now.</p>
          ) : !data?.transactions.length ? (
            <div className="rounded-xl bg-slate-50 px-4 py-6 text-center"><div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-white"><Clock3 size={18} color="#94a3b8" /></div><p className="text-xs font-bold text-slate-600">No wallet transactions yet</p><p className="mt-1 text-[10px] text-slate-400">Your activity will appear here when wallet services are activated.</p></div>
          ) : data.transactions.map((item) => (
            <div key={item.id} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0">
              <div className="rounded-xl bg-slate-50 p-2">{item.eventType === 'funding' ? <ArrowDownLeft size={17} color={TEAL} /> : <ArrowUpRight size={17} color={NAVY} />}</div>
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-700">{labelEvent(item.eventType)}</p><p className="text-[10px] text-slate-400">{item.createdAt ? new Date(item.createdAt).toLocaleString('en-NG') : 'Date pending'}</p></div>
              <div className="text-right"><p className="text-xs font-extrabold text-[#16305e]">{naira(item.amountKobo)}</p><p className="text-[9px] text-slate-400">{item.status}</p></div>
            </div>
          ))}
        </section>

        <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
          <ShieldCheck size={22} className="mx-auto mb-2" color={TEAL} />
          <p className="text-xs font-extrabold text-[#16305e]">Your money must always reconcile</p>
          <p className="mt-1 text-[10px] leading-relaxed text-slate-500">OGas is building the wallet ledger and licensed-partner controls before accepting wallet deposits or processing wallet withdrawals.</p>
          <Link href="/how-escrow-works" className="mt-3 inline-block text-xs font-bold text-[#12a5b0]">Understand OGas escrow →</Link>
        </div>
      </main>
    </div>
  );
}
