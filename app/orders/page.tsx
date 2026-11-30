'use client';

import { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { authHeaders } from '@/lib/client-auth';
import Link from 'next/link';
import {
  CheckCircle, Loader2, KeyRound, Package, Clock3, History,
  ArrowUpRight, RefreshCw, Store, Truck, ShieldCheck, AlertCircle,
} from 'lucide-react';
import ChatButton from '@/components/ChatButton';

const NAVY = '#16305e';
const TEAL = '#12a5b0';
type Tab = 'active' | 'history';

interface Order {
  id: string;
  sellerName?: string;
  sellerPhone?: string;
  items?: { size: string; quantity: number; unitPrice: number }[];
  totalAmount?: number;
  deliveryFee?: number;
  status: string;
  paymentMethod?: string;
  paymentReference?: string;
  createdAt: any;
  kgDelivered?: number;
  gasSize?: string;
  quantity?: number;
  pricePerKg?: number;
  total?: number;
  totalPrice?: number;
  paystackRef?: string;
  paystackReference?: string;
  deliveryType?: string;
}

const HISTORY_STATUSES = new Set(['completed', 'cancelled', 'canceled', 'refunded', 'failed', 'rejected']);
const dateValue = (value: any) => {
  if (!value) return 0;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};
const formatDate = (value: any) => dateValue(value)
  ? new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(dateValue(value)))
  : 'Date unavailable';
const naira = (amount: number) => `₦${Math.round(Number(amount) || 0).toLocaleString('en-NG')}`;

function OrdersContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const success = searchParams.get('success');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('active');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [doorCodes, setDoorCodes] = useState<Record<string, string>>({});
  const [callbackState, setCallbackState] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
  const [callbackMessage, setCallbackMessage] = useState('');

  useEffect(() => {
    const reference = searchParams.get('reference') || searchParams.get('trxref');
    const orderId = searchParams.get('ref') || searchParams.get('orderId') || undefined;
    if (!reference || callbackState !== 'idle' || !user) return;
    let cancelled = false;
    setCallbackState('verifying');
    setCallbackMessage('Confirming your payment...');
    (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/verify-payment', { method: 'POST', headers, body: JSON.stringify({ reference, orderId }) });
        const data = await res.json();
        if (cancelled) return;
        setCallbackState(data.success ? 'success' : 'error');
        setCallbackMessage(data.success
          ? 'Payment confirmed. Your order is protected in the OGas order flow.'
          : data.message || 'We could not confirm this payment. Contact support if you were charged.');
      } catch {
        if (!cancelled) {
          setCallbackState('error');
          setCallbackMessage('Network error confirming payment. Contact support if you were charged.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [searchParams, callbackState, user]);

  // Subscribe to the signed-in buyer's orders in real time. Sort locally so
  // this query does not depend on a composite Firestore index being deployed.
  useEffect(() => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLoadError('');
    const q = query(collection(db, 'orders'), where('buyerId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })) as Order[];
      rows.sort((a, b) => dateValue(b.createdAt) - dateValue(a.createdAt));
      setOrders(rows);
      setLoading(false);
      setLoadError('');
    }, (error) => {
      console.error('orders subscription failed', error);
      setLoadError('We could not refresh your orders. Check your connection and try again.');
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user || orders.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await authHeaders();
        const next: Record<string, string> = {};
        for (const order of orders) {
          const held = ['paid', 'confirmed', 'out_for_delivery', 'delivered'].includes(order.status);
          if (!held) continue;
          try {
            const cached = sessionStorage.getItem(`ogas-door-${order.id}`);
            if (cached) { next[order.id] = cached; continue; }
          } catch { /* private browsing may block session storage */ }
          try {
            const res = await fetch(`/api/door-code?orderId=${encodeURIComponent(order.id)}`, { headers });
            const data = await res.json();
            if (data.doorCode) next[order.id] = data.doorCode;
          } catch { /* a code lookup should not hide the order itself */ }
        }
        if (!cancelled) setDoorCodes(next);
      } catch (error) {
        console.error('door code lookup failed', error);
      }
    })();
    return () => { cancelled = true; };
  }, [user, orders]);

  const confirmDelivery = async (orderId: string) => {
    if (!confirm('Have you received your gas? This releases escrow to the seller.')) return;
    setConfirming(orderId);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/release-escrow', { method: 'POST', headers, body: JSON.stringify({ orderId, action: 'buyer_confirm' }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Could not confirm delivery');
      alert('Delivery confirmed.');
    } catch (error: any) {
      alert(error.message || 'Error confirming delivery. Please try again.');
    } finally {
      setConfirming(null);
    }
  };

  const activeOrders = useMemo(() => orders.filter((o) => !HISTORY_STATUSES.has(String(o.status || '').toLowerCase())), [orders]);
  const historyOrders = useMemo(() => orders.filter((o) => HISTORY_STATUSES.has(String(o.status || '').toLowerCase())), [orders]);
  const visibleOrders = tab === 'active' ? activeOrders : historyOrders;

  const normalizeOrder = (order: Order) => {
    const items = order.items?.length ? order.items : order.gasSize ? [{
      size: order.gasSize, quantity: order.quantity || 1, unitPrice: order.pricePerKg || 0,
    }] : [];
    return {
      ...order,
      items,
      totalAmount: Number(order.totalAmount || order.total || order.totalPrice || 0),
      paymentReference: order.paymentReference || order.paystackRef || order.paystackReference || '',
    };
  };

  const statusMeta = (status: string) => {
    switch (status) {
      case 'paid': return { label: 'Paid · Preparing', tone: 'green', icon: ShieldCheck };
      case 'pending_payment': return { label: 'Awaiting payment', tone: 'amber', icon: Clock3 };
      case 'pending_cash': return { label: 'Cash · Awaiting collection', tone: 'teal', icon: Clock3 };
      case 'confirmed': return { label: 'Confirmed', tone: 'green', icon: CheckCircle };
      case 'out_for_delivery': return { label: 'On the way', tone: 'blue', icon: Truck };
      case 'delivered': return { label: 'Delivered · Confirm receipt', tone: 'blue', icon: Package };
      case 'completed': return { label: 'Completed', tone: 'green', icon: CheckCircle };
      case 'cancelled':
      case 'canceled': return { label: 'Cancelled', tone: 'muted', icon: AlertCircle };
      case 'refunded': return { label: 'Refunded', tone: 'muted', icon: RefreshCw };
      default: return { label: String(status || 'Processing').replaceAll('_', ' '), tone: 'muted', icon: Clock3 };
    }
  };
  const toneClass = (tone: string) => ({
    green: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-800 border-amber-100',
    teal: 'bg-teal-50 text-teal-700 border-teal-100',
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
    muted: 'bg-slate-100 text-slate-600 border-slate-200',
  }[tone] || 'bg-slate-100 text-slate-600 border-slate-200');

  if (!user) {
    return <main className="min-h-screen flex items-center justify-center p-6" style={{ background: '#f4f6f8' }}>
      <div className="max-w-sm text-center rounded-3xl bg-white p-8 shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: '#e8f7f7', color: TEAL }}><Package size={26} /></div>
        <h1 className="text-xl font-black" style={{ color: NAVY }}>Your OGas orders</h1>
        <p className="mt-2 text-sm text-slate-500">Sign in to follow every refill from order to delivery.</p>
        <Link href="/login" className="mt-5 inline-flex rounded-xl px-5 py-3 font-bold text-white" style={{ background: NAVY }}>Sign in</Link>
      </div>
    </main>;
  }

  return (
    <main className="min-h-screen px-4 pb-28 pt-5" style={{ background: '#f3f6f8' }}>
      <div className="mx-auto max-w-xl">
        <section className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg, #10264b 0%, #163b70 62%, #087f89 140%)' }}>
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[24px] border-white/5" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-teal-200">OGAS · YOUR REFILL JOURNEY</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight">My Orders</h1>
              <p className="mt-1 max-w-xs text-sm text-blue-100">Every refill, every update, all in one place.</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><Package size={25} /></div>
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100">In progress</p>
              <p className="mt-1 text-2xl font-black tabular-nums">{activeOrders.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100">Past orders</p>
              <p className="mt-1 text-2xl font-black tabular-nums">{historyOrders.length}</p>
            </div>
          </div>
        </section>

        {success && callbackState === 'idle' && <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Your payment return was received. We’re checking the order status now.</div>}
        {callbackState !== 'idle' && <div className={`mt-4 rounded-2xl border p-4 text-sm ${callbackState === 'error' ? 'border-red-200 bg-red-50 text-red-700' : callbackState === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-blue-200 bg-blue-50 text-blue-800'}`}>
          <div className="flex items-center gap-2 font-bold">{callbackState === 'verifying' && <Loader2 className="animate-spin" size={16} />}{callbackState === 'error' ? 'Payment needs attention' : callbackState === 'success' ? 'Payment update' : 'Checking payment'}</div>
          <p className="mt-1">{callbackMessage}</p>
        </div>}

        <div className="mt-5 grid grid-cols-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm" role="tablist" aria-label="Order categories">
          <button type="button" role="tab" aria-selected={tab === 'active'} onClick={() => setTab('active')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-extrabold transition ${tab === 'active' ? 'text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`} style={tab === 'active' ? { background: NAVY } : undefined}>
            <Clock3 size={16} /> In progress <span className="rounded-full px-2 py-0.5 text-[10px]" style={tab === 'active' ? { background: 'rgba(255,255,255,.18)' } : { background: '#edf1f5' }}>{activeOrders.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'history'} onClick={() => setTab('history')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-extrabold transition ${tab === 'history' ? 'text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`} style={tab === 'history' ? { background: NAVY } : undefined}>
            <History size={16} /> History <span className="rounded-full px-2 py-0.5 text-[10px]" style={tab === 'history' ? { background: 'rgba(255,255,255,.18)' } : { background: '#edf1f5' }}>{historyOrders.length}</span>
          </button>
        </div>

        {loadError && <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertCircle size={18} className="mt-0.5 shrink-0" /><div><p className="font-bold">Orders could not refresh</p><p className="mt-1">{loadError}</p></div></div>}

        {loading ? <div className="mt-8 flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading your OGas journey…</div> :
          visibleOrders.length === 0 ? <section className="mt-5 rounded-3xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: '#e9f7f7', color: TEAL }}>{tab === 'active' ? <Package size={30} /> : <History size={30} />}</div>
            <h2 className="mt-4 text-lg font-black text-slate-800">{tab === 'active' ? 'Your next refill starts here' : 'Your history is clear'}</h2>
            <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-slate-500">{tab === 'active' ? 'When you place an order with a verified OGas seller, it will appear here automatically with live progress updates.' : 'Completed, cancelled and refunded orders will be kept here for easy reference.'}</p>
            {tab === 'active' && <Link href="/buy" className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold text-white shadow-sm" style={{ background: TEAL }}>Find gas near you <ArrowUpRight size={16} /></Link>}
          </section> :
          <div className="mt-4 space-y-3">
            {visibleOrders.map((raw) => {
              const order = normalizeOrder(raw);
              const meta = statusMeta(order.status);
              const StatusIcon = meta.icon;
              return <article key={order.id} className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_4px_18px_rgba(20,40,70,.055)]">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-slate-400">{tab === 'history' ? 'PAST REFILL' : 'OGAS REFILL ORDER'}</p>
                      <h3 className="mt-1 truncate text-lg font-black text-slate-900">{order.sellerName || 'OGas seller'}</h3>
                      <p className="mt-0.5 text-xs text-slate-400">#{order.id.slice(-6).toUpperCase()} · {formatDate(order.createdAt)}</p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[10px] font-extrabold capitalize ${toneClass(meta.tone)}`}><StatusIcon size={12} />{meta.label}</span>
                  </div>

                  <div className="mt-4 rounded-2xl bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-700"><Package size={16} className="text-teal-600" />{order.items.map((item) => `${item.size}kg × ${item.quantity}`).join(', ') || 'LPG refill'}</div>
                      <span className="text-base font-black" style={{ color: NAVY }}>{naira(order.totalAmount)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">{order.deliveryType === 'delivery' ? <Truck size={12} /> : <Store size={12} />}{order.deliveryType === 'delivery' ? 'Delivery' : 'Store pickup'}</span>
                      <span>{order.paymentMethod === 'cash' || order.paymentMethod === 'pending_cash' ? 'Cash' : order.paymentMethod === 'split' ? 'Split payment' : 'Online payment'}</span>
                    </div>
                    {order.kgDelivered && <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-extrabold text-teal-700"><span>⚖️ Actual weight recorded</span><span>{order.kgDelivered}kg</span></div>}
                  </div>

                  {doorCodes[order.id] && <div className="mt-3 rounded-2xl border border-teal-100 bg-teal-50 p-3 text-center">
                    <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-teal-700"><KeyRound size={12} /> Private delivery code</p>
                    <p className="mt-1 font-mono text-2xl font-black tracking-[.28em]" style={{ color: NAVY }}>{doorCodes[order.id]}</p>
                    <p className="mt-1 text-[10px] text-teal-800">Only share this with the seller at handover.</p>
                  </div>}

                  {tab === 'active' && <div className="mt-3 space-y-2">
                    <ChatButton orderId={order.id} label="Message store" />
                    {['out_for_delivery', 'delivered', 'paid', 'confirmed'].includes(order.status) && <button type="button" onClick={() => confirmDelivery(order.id)} disabled={confirming === order.id} className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold text-white disabled:opacity-60" style={{ background: '#0b9865' }}>
                      {confirming === order.id ? <Loader2 className="animate-spin" size={17} /> : <CheckCircle size={17} />}{confirming === order.id ? 'Confirming…' : 'I have received my gas'}
                    </button>}
                  </div>}
                  {tab === 'history' && order.paymentReference && <p className="mt-3 text-[10px] text-slate-400">Payment reference: {order.paymentReference}</p>}
                </div>
                {tab === 'history' && <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[10px] font-semibold text-slate-400">Saved in your OGas order history</div>}
              </article>;
            })}
          </div>
        }
        <p className="mt-6 text-center text-[10px] font-semibold tracking-wide text-slate-400">OGAS MARKETPLACE · YOUR REFILL, YOUR RECORD</p>
      </div>
    </main>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={<div className="flex min-h-screen items-center justify-center" style={{ background: '#f3f6f8' }}><Loader2 className="animate-spin" style={{ color: TEAL }} /></div>}>
    <OrdersContent />
  </Suspense>;
}
