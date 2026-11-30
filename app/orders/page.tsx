'use client';

import { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { authHeaders } from '@/lib/client-auth';
import Link from 'next/link';
import {
  CheckCircle, Loader2, KeyRound, Package, Clock3, History,
  ShoppingBag, ArrowUpRight, RefreshCw, AlertCircle, Truck,
  Store, ShieldCheck, ReceiptText
} from 'lucide-react';
import ChatButton from '@/components/ChatButton';

const NAVY = '#16305e';
const TEAL = '#12a5b0';
const MUTED = '#778397';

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
  updatedAt?: any;
  kgDelivered?: number;
  gasSize?: string;
  quantity?: number;
  pricePerKg?: number;
  total?: number;
  totalPrice?: number;
  paystackRef?: string;
  paystackReference?: string;
  deliveryType?: string;
  paymentStatus?: string;
}

type ViewTab = 'active' | 'history';

const HISTORY_STATUSES = new Set([
  'completed', 'cancelled', 'canceled', 'expired', 'failed', 'refunded'
]);

function isHistoryOrder(order: Order) {
  return HISTORY_STATUSES.has(String(order.status || '').toLowerCase());
}

function formatDate(value: any) {
  try {
    const date = value?.toDate ? value.toDate() : value?.seconds ? new Date(value.seconds * 1000) : new Date(value);
    if (Number.isNaN(date.getTime())) return 'Date unavailable';
    return new Intl.DateTimeFormat('en-NG', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit'
    }).format(date);
  } catch {
    return 'Date unavailable';
  }
}

function formatStatus(status: string) {
  const labels: Record<string, string> = {
    pending: 'Awaiting store', pending_cash: 'Cash payment at store',
    pending_payment: 'Awaiting payment', paid: 'Payment received',
    confirmed: 'Order accepted', accepted: 'Order accepted',
    out_for_delivery: 'On the way', delivered: 'Delivered · confirmation needed',
    completed: 'Completed', cancelled: 'Cancelled', canceled: 'Cancelled',
    expired: 'Expired', failed: 'Not completed', refunded: 'Refunded',
    disputed: 'Under review'
  };
  return labels[status] || status.replaceAll('_', ' ');
}

function statusTone(status: string) {
  if (['completed', 'paid'].includes(status)) return { bg: '#e9f8f1', fg: '#08794c', dot: '#0fa958' };
  if (['cancelled', 'canceled', 'expired', 'failed', 'refunded'].includes(status)) return { bg: '#f3f4f6', fg: '#687386', dot: '#8b95a5' };
  if (['out_for_delivery', 'confirmed', 'accepted', 'delivered'].includes(status)) return { bg: '#edf2fb', fg: NAVY, dot: '#4772b8' };
  return { bg: '#e8f7f8', fg: '#087f88', dot: TEAL };
}

function OrdersContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const success = searchParams.get('success');

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<ViewTab>('active');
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
    setCallbackMessage('Confirming your payment…');

    (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/verify-payment', {
          method: 'POST', headers, body: JSON.stringify({ reference, orderId }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (data.success) {
          setCallbackState('success');
          setCallbackMessage('Payment confirmed. Your order is protected in the OGas flow.');
        } else {
          setCallbackState('error');
          setCallbackMessage(data.message || 'We could not confirm this payment. Contact support if you were charged.');
        }
      } catch {
        if (!cancelled) {
          setCallbackState('error');
          setCallbackMessage('Network error confirming payment. Contact support if you were charged.');
        }
      }
    })();

    return () => { cancelled = true; };
  }, [searchParams, callbackState, user]);

  // The live Firestore subscription keeps the page current. Terminal statuses
  // are automatically presented in History; no manual archiving is required.
  useEffect(() => {
    if (!user) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    const q = query(
      collection(db, 'orders'),
      where('buyerId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const rows = snapshot.docs.map((orderDoc) => ({
        id: orderDoc.id, ...orderDoc.data()
      })) as Order[];
      setOrders(rows);
      setLoading(false);
      setLoadError('');
    }, (error) => {
      console.error('buyer-orders subscription', error);
      setLoadError('We could not refresh your orders. Check your connection and try again.');
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  const activeOrders = useMemo(() => orders.filter((order) => !isHistoryOrder(order)), [orders]);
  const historyOrders = useMemo(() => orders.filter(isHistoryOrder), [orders]);
  const visibleOrders = tab === 'active' ? activeOrders : historyOrders;

  useEffect(() => {
    if (!user || activeOrders.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await authHeaders();
        const next: Record<string, string> = {};
        for (const order of activeOrders) {
          const held = ['paid', 'confirmed', 'out_for_delivery', 'delivered'].includes(order.status);
          if (!held) continue;
          try {
            const cached = sessionStorage.getItem(`ogas-door-${order.id}`);
            if (cached) {
              next[order.id] = cached;
              continue;
            }
          } catch { /* session storage may be unavailable */ }
          try {
            const res = await fetch(`/api/door-code?orderId=${order.id}`, { headers });
            const data = await res.json();
            if (data.doorCode) next[order.id] = data.doorCode;
          } catch { /* a missing code should not block the order list */ }
        }
        if (!cancelled) setDoorCodes(next);
      } catch { /* keep the order list usable if auth refresh fails */ }
    })();
    return () => { cancelled = true; };
  }, [user, activeOrders]);

  const confirmDelivery = async (orderId: string) => {
    if (!confirm('Have you received your gas? This confirms delivery and may release escrow to the seller.')) return;
    setConfirming(orderId);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/release-escrow', {
        method: 'POST', headers, body: JSON.stringify({ orderId, action: 'buyer_confirm' }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Could not confirm delivery');
      alert('Delivery confirmed.');
    } catch (e: any) {
      alert(e.message || 'Error confirming delivery. Please try again.');
    } finally {
      setConfirming(null);
    }
  };

  const normalizeOrder = (order: Order) => {
    const items = order.items?.length ? order.items : (order.gasSize ? [{
      size: order.gasSize,
      quantity: order.quantity || 1,
      unitPrice: order.pricePerKg || 0,
    }] : []);
    return {
      ...order,
      items,
      totalAmount: Number(order.totalAmount || order.total || order.totalPrice || 0),
      paymentReference: order.paymentReference || order.paystackRef || order.paystackReference || '',
    };
  };

  if (!user) {
    return (
      <div className="min-h-screen p-4 flex items-center justify-center" style={{ background: '#f5f7fa' }}>
        <div className="text-center rounded-3xl bg-white p-8 shadow-sm max-w-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: '#e8f7f8', color: TEAL }}><ShoppingBag size={25} /></div>
          <p className="mb-4 text-sm font-semibold" style={{ color: MUTED }}>Sign in to see your OGas orders and purchase history.</p>
          <Link href="/login" className="inline-flex rounded-xl px-6 py-3 font-bold text-white" style={{ background: NAVY }}>Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 pb-28" style={{ background: '#f5f7fa', color: NAVY }}>
      <div className="mx-auto max-w-2xl">
        <header className="relative overflow-hidden rounded-b-[2rem] px-5 pb-6 pt-6 text-white" style={{ background: 'linear-gradient(135deg, #10264b 0%, #16305e 62%, #147f8a 140%)' }}>
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-2 -top-8 h-28 w-28 rounded-full border border-white/10" />
          <div className="relative flex items-center justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.24em]" style={{ color: '#9bdce0' }}>OGas · Your account</p>
              <h1 className="mt-2 text-[27px] font-black tracking-tight">Orders & history</h1>
              <p className="mt-1 text-sm" style={{ color: '#c5d3e8' }}>Every refill. Every record. All in one place.</p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10"><ReceiptText size={23} /></div>
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-[11px] font-semibold" style={{ color: '#c5d3e8' }}><Clock3 size={13} /> In progress</div>
              <p className="mt-1 text-2xl font-black tabular-nums">{activeOrders.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-[11px] font-semibold" style={{ color: '#c5d3e8' }}><History size={13} /> History</div>
              <p className="mt-1 text-2xl font-black tabular-nums">{historyOrders.length}</p>
            </div>
          </div>
        </header>

        {success && callbackState === 'idle' && (
          <div className="mt-4 rounded-2xl border p-4" style={{ background: '#e9f8f1', borderColor: '#b7e8cd' }}>
            <p className="font-extrabold" style={{ color: '#08794c' }}>Order submitted</p>
            <p className="mt-1 text-sm" style={{ color: '#256b50' }}>Your order should appear below as soon as it is saved. Check its status before placing another order.</p>
          </div>
        )}
        {(callbackState === 'verifying' || callbackState === 'success' || callbackState === 'error') && (
          <div className="mt-4 flex gap-3 rounded-2xl border p-4" style={{
            background: callbackState === 'error' ? '#fff1f0' : callbackState === 'success' ? '#e9f8f1' : '#edf2fb',
            borderColor: callbackState === 'error' ? '#f3c1bd' : callbackState === 'success' ? '#b7e8cd' : '#c4d2ee'
          }}>
            {callbackState === 'verifying' ? <Loader2 className="mt-0.5 animate-spin" size={18} /> : callbackState === 'success' ? <ShieldCheck className="mt-0.5" size={18} /> : <AlertCircle className="mt-0.5" size={18} />}
            <div><p className="text-sm font-bold">{callbackState === 'verifying' ? 'Verifying payment' : callbackState === 'success' ? 'Payment update' : 'Payment needs attention'}</p><p className="mt-1 text-sm">{callbackMessage}</p></div>
          </div>
        )}

        <div className="mt-5 rounded-2xl border bg-white p-1.5 shadow-sm" style={{ borderColor: '#e8edf3' }}>
          <div className="grid grid-cols-2 gap-1">
            <button onClick={() => setTab('active')} className="flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-extrabold transition" style={{ background: tab === 'active' ? NAVY : 'transparent', color: tab === 'active' ? '#fff' : MUTED }}>
              <Package size={16} /> In progress <span className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: tab === 'active' ? 'rgba(255,255,255,.16)' : '#f0f3f7' }}>{activeOrders.length}</span>
            </button>
            <button onClick={() => setTab('history')} className="flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-extrabold transition" style={{ background: tab === 'history' ? NAVY : 'transparent', color: tab === 'history' ? '#fff' : MUTED }}>
              <History size={16} /> History <span className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: tab === 'history' ? 'rgba(255,255,255,.16)' : '#f0f3f7' }}>{historyOrders.length}</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertCircle size={18} className="mt-0.5 shrink-0" /><p>{loadError}</p>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center py-16 text-sm" style={{ color: MUTED }}><Loader2 className="mb-3 animate-spin" size={25} style={{ color: TEAL }} />Loading your records…</div>
        ) : visibleOrders.length === 0 ? (
          <div className="mt-5 rounded-3xl border bg-white px-6 py-10 text-center shadow-sm" style={{ borderColor: '#e8edf3' }}>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: tab === 'active' ? '#e8f7f8' : '#eef2f8', color: tab === 'active' ? TEAL : NAVY }}>
              {tab === 'active' ? <ShoppingBag size={28} /> : <History size={28} />}
            </div>
            <h2 className="mt-4 text-lg font-black">{tab === 'active' ? 'Nothing in progress' : 'Your history starts here'}</h2>
            <p className="mx-auto mt-2 max-w-xs text-sm leading-6" style={{ color: MUTED }}>
              {tab === 'active' ? 'When you place an order with a verified OGas seller, you’ll see live updates here.' : 'Completed, cancelled and expired orders will be kept here automatically for your records.'}
            </p>
            {tab === 'active' && <Link href="/buy" className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold text-white" style={{ background: TEAL }}>Find gas near you <ArrowUpRight size={16} /></Link>}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {visibleOrders.map((order) => {
              const o = normalizeOrder(order);
              const tone = statusTone(order.status);
              const terminal = isHistoryOrder(order);
              return (
                <article key={order.id} className="overflow-hidden rounded-3xl border bg-white shadow-sm" style={{ borderColor: '#e8edf3' }}>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em]" style={{ color: TEAL }}>{terminal ? 'Order record' : 'Marketplace order'}</p>
                        <h3 className="mt-1 truncate text-lg font-black">{o.sellerName || 'OGas seller'}</h3>
                        <p className="mt-1 text-[11px]" style={{ color: MUTED }}>#{order.id.slice(-7).toUpperCase()} · {formatDate(order.createdAt)}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-extrabold" style={{ background: tone.bg, color: tone.fg }}>
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone.dot }} />{formatStatus(order.status)}
                      </span>
                    </div>

                    <div className="my-4 rounded-2xl p-3.5" style={{ background: '#f6f8fb' }}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold" style={{ color: '#4c5b70' }}>
                          {order.deliveryType === 'delivery' ? <Truck size={15} /> : <Store size={15} />}
                          {order.deliveryType === 'delivery' ? 'Delivery' : 'Store pickup'}
                        </div>
                        <span className="text-xs font-bold" style={{ color: MUTED }}>{order.paymentMethod === 'cash' || order.paymentMethod === 'split' ? 'Cash / split' : 'Online payment'}</span>
                      </div>
                      <div className="mt-3 space-y-1.5">
                        {o.items.map((item, i) => (
                          <div key={i} className="flex justify-between gap-3 text-sm">
                            <span style={{ color: '#66758a' }}>{item.size} kg <span className="text-xs">× {item.quantity}</span></span>
                            <span className="font-semibold tabular-nums">₦{(Number(item.unitPrice || 0) * Number(item.quantity || 1)).toLocaleString('en-NG')}</span>
                          </div>
                        ))}
                        {order.kgDelivered ? <div className="flex justify-between border-t pt-2 text-xs font-bold" style={{ borderColor: '#e2e8ef', color: '#087f88' }}><span>Scale-verified weight</span><span>{order.kgDelivered} kg</span></div> : null}
                        <div className="flex justify-between text-xs"><span style={{ color: MUTED }}>Delivery fee</span><span>₦{Number(order.deliveryFee || 0).toLocaleString('en-NG')}</span></div>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: '#e2e8ef' }}>
                        <span className="text-xs font-bold" style={{ color: MUTED }}>Order total</span>
                        <span className="text-xl font-black tabular-nums" style={{ color: NAVY }}>₦{o.totalAmount.toLocaleString('en-NG')}</span>
                      </div>
                    </div>

                    {doorCodes[order.id] && !terminal && (
                      <div className="mb-3 rounded-2xl border p-3 text-center" style={{ background: '#e8f7f8', borderColor: '#bfe6e9' }}>
                        <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase tracking-wider" style={{ color: TEAL }}><KeyRound size={12} /> Private handover code</p>
                        <p className="mt-1 font-mono text-2xl font-black tracking-[0.3em]" style={{ color: NAVY }}>{doorCodes[order.id]}</p>
                        <p className="mt-1 text-[10px]" style={{ color: MUTED }}>Only share with the seller at handover.</p>
                      </div>
                    )}

                    {!terminal && (
                      <>
                        <ChatButton orderId={order.id} label="Message seller" />
                        {(order.status === 'out_for_delivery' || order.status === 'delivered' || order.status === 'paid' || order.status === 'confirmed') && (
                          <button onClick={() => confirmDelivery(order.id)} disabled={confirming === order.id} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold text-white disabled:opacity-60" style={{ background: '#0b9560' }}>
                            {confirming === order.id ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle size={17} />}
                            {confirming === order.id ? 'Confirming…' : 'I have received my gas'}
                          </button>
                        )}
                      </>
                    )}
                    {terminal && <div className="flex items-center gap-2 border-t pt-3 text-xs font-semibold" style={{ borderColor: '#eef1f5', color: MUTED }}><ShieldCheck size={15} /> Saved in your OGas transaction history</div>}
                    {o.paymentReference && <p className="mt-3 break-all text-[10px]" style={{ color: MUTED }}>Payment reference: {o.paymentReference}</p>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <div className="mt-6 flex items-center justify-center gap-2 pb-5 text-[10px] font-semibold" style={{ color: '#9aa5b4' }}>
          <ShieldCheck size={13} /> Your OGas order records stay linked to your account
        </div>
      </div>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center" style={{ background: '#f5f7fa' }}><Loader2 className="animate-spin" style={{ color: TEAL }} /></div>}>
      <OrdersContent />
    </Suspense>
  );
}
