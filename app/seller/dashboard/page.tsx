'use client';

import { useAuth } from '../../hooks/useAuth';
import { useEffect, useRef, useState } from 'react';
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, orderBy, onSnapshot, updateDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { Flame, Package, MapPin, CheckCircle, Truck, Star, LogOut, Banknote, KeyRound, MessageSquare, Power, Save, Minus, Plus, QrCode } from 'lucide-react';
import ChatButton from '@/components/ChatButton';
import { authHeaders } from '@/lib/client-auth';
import Link from 'next/link';
import SellerVerifiedCard from '@/components/SellerVerifiedCard';
import ProveYourShopCard from '@/components/seller/ProveYourShopCard';
import SellerNotificationSetup from '@/app/components/SellerNotificationSetup';
import { getSellerBadge } from '@/lib/seller-badges';
import { MIN_PRICE_PER_KG, MAX_PRICE_PER_KG } from '@/lib/pricing';

const NAVY = '#16305e', TEAL = '#12a5b0';

function newWalkinSaleId() {
  return `walkin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

interface Order {
  cashBalance?: number;
  cashCollected?: boolean;
  id: string;
  buyerName?: string;
  buyerPhone: string;
  buyerAddress: string;
  items: { size: string; quantity: number; price: number }[];
  totalAmount: number;
  deliveryType: string;
  status: string;
  paymentStatus: string;
  paystackRef: string;
  createdAt: any;
}

export default function SellerDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [isSeller, setIsSeller] = useState(false);
  const [checking, setChecking] = useState(true);
  const [sellerData, setSellerData] = useState<any>(null);

  useEffect(() => {
    if (!user) { setChecking(false); return; }
    getDoc(doc(db, 'sellers', user.uid)).then((snap) => {
      setIsSeller(snap.exists());
      if (snap.exists()) setSellerData(snap.data());
      setChecking(false);
    });
  }, [user]);

  if (authLoading || checking) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#f4f6f8' }}>
        <div className="animate-pulse font-bold text-sm" style={{ color: NAVY }}>Loading your store…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: '#f4f6f8' }}>
        <div className="text-center">
          <p className="text-lg font-extrabold mb-4" style={{ color: NAVY }}>Seller sign in</p>
          <a href="/seller/login" className="inline-block text-white font-bold px-8 py-3 rounded-xl" style={{ background: TEAL }}>Sign In</a>
        </div>
      </div>
    );
  }

  if (!isSeller) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: '#f4f6f8' }}>
        <div className="text-center">
          <p className="text-lg font-extrabold mb-1" style={{ color: NAVY }}>No store on this number</p>
          <p className="text-sm mb-4" style={{ color: '#8a8f98' }}>Register your gas shop to start selling.</p>
          <a href="/seller/register" className="inline-block text-white font-bold px-8 py-3 rounded-xl" style={{ background: TEAL }}>Register store</a>
        </div>
      </div>
    );
  }

  return <SellerStudio userId={user.uid} sellerData={sellerData} />;
}

/* ==================================================================
   SELLER STUDIO — inventory control + orders
   ================================================================== */
function SellerStudio({ userId, sellerData }: { userId: string; sellerData: any }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('');
  const [savingFee, setSavingFee] = useState(false);
  const [deliveryFeeNotice, setDeliveryFeeNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [walkinKg, setWalkinKg] = useState('');
  const [walkinTotal, setWalkinTotal] = useState('');
  const [walkinPhone, setWalkinPhone] = useState('');
  const [walkinPaymentType, setWalkinPaymentType] = useState<'cash' | 'transfer'>('cash');
  const [walkinTransferConfirmed, setWalkinTransferConfirmed] = useState(false);
  const [walkinClientSaleId, setWalkinClientSaleId] = useState(() => newWalkinSaleId());
  const [savingWalkin, setSavingWalkin] = useState(false);
  const [walkinReceiptUrl, setWalkinReceiptUrl] = useState('');
  const [receiptCopyStatus, setReceiptCopyStatus] = useState('');
  const [stats, setStats] = useState({ total: 0, pending: 0, confirmed: 0, delivered: 0, revenue: 0 });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'new' | 'active' | 'completed'>('new');
  const [respondingOrderId, setRespondingOrderId] = useState<string | null>(null);
  const orderSnapshotInitialized = useRef(false);
  const knownActionableOrderIds = useRef<Set<string>>(new Set());

  // Auto-expire stale unpaid orders (30-minute payment window)
  useEffect(() => {
    try {
      const nowMs = Date.now();
      const staleIds = (orders as any[])
        .filter((o: any) => o.status === 'pending_payment' && o.paymentStatus === 'pending')
        .filter((o: any) => {
          const ts = o.expiresAt?.toMillis ? o.expiresAt.toMillis() : o.expiresAt ? new Date(o.expiresAt).getTime() : null;
          if (ts) return ts < nowMs;
          const up = o.updatedAt?.toMillis ? o.updatedAt.toMillis() : new Date(o.updatedAt || 0).getTime();
          return up < nowMs - 30 * 60 * 1000;
        })
        .map((o: any) => o.id);
      if (staleIds.length === 0) return;
      (async () => {
        try {
          const headers = await authHeaders();
          await fetch('/api/expire-orders', { method: 'POST', headers, body: JSON.stringify({ orderIds: staleIds }) });
        } catch { /* non-blocking */ }
      })();
    } catch { /* non-blocking */ }
  }, [orders]);
  const [weighOrder, setWeighOrder] = useState<any | null>(null);
  const [weighKg, setWeighKg] = useState('');
  const [doorInputs, setDoorInputs] = useState<Record<string, string>>({});

  /* --- inventory state (editable) --- */
  const [isOpen, setIsOpen] = useState(sellerData?.isActive !== false);
  const [price, setPrice] = useState<string>(String(sellerData?.pricePerKg || ''));
  const [stock, setStock] = useState<number>(Number(sellerData?.kgInStock ?? sellerData?.stockKg ?? 0));
  const [stockBase, setStockBase] = useState<number>(Number(sellerData?.kgInStock ?? sellerData?.stockKg ?? 0));
  const [stockDirty, setStockDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const refreshStore = async () => {
    const snap = await getDoc(doc(db, 'sellers', userId));
    if (snap.exists()) {
      const d = snap.data();
      setIsOpen(d.isActive !== false);
      if (d.pricePerKg) setPrice(String(d.pricePerKg));
      const latestStock = Number(d.kgInStock ?? d.stockKg ?? 0);
      setStock(latestStock);
      setStockBase(latestStock);
    }
  };

  // Keep Seller Studio synchronized with order and walk-in inventory deductions.
  // Preserve unsaved manual adjustments until the seller saves them.
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'sellers', userId), (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      setIsOpen(data.isActive !== false);
      if (data.pricePerKg) setPrice(String(data.pricePerKg));
      const latestStock = Number(data.kgInStock ?? data.stockKg ?? 0);
      if (!stockDirty) {
        setStock(latestStock);
        setStockBase(latestStock);
      }
    });
    return () => unsubscribe();
  }, [userId, stockDirty]);

  /* live open/closed toggle — instant marketplace visibility */
  const toggleOpen = async () => {
    const next = !isOpen;
    setIsOpen(next);
    await updateDoc(doc(db, 'sellers', userId), { isActive: next, updatedAt: new Date().toISOString() });
  };

  const saveInventory = async () => {
    const p = Number(price);
    if (!p || p < MIN_PRICE_PER_KG || p > MAX_PRICE_PER_KG) {
      alert(`Enter a price between ₦${MIN_PRICE_PER_KG.toLocaleString()} and ₦${MAX_PRICE_PER_KG.toLocaleString()} per kg.`);
      return;
    }
    setSaving(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/seller-inventory', {
        method: 'POST',
        headers,
        body: JSON.stringify({ pricePerKg: p, stockAdjustmentKg: stock - stockBase }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'Could not save inventory');
      const latestStock = Number(data.kgInStock);
      setStock(latestStock);
      setStockBase(latestStock);
      setStockDirty(false);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
    } catch (err: any) {
      alert('Could not save: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  /* --- orders (unchanged logic, new clothes) --- */
  useEffect(() => {
    const q = query(collection(db, 'orders'), where('sellerId', '==', userId), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ordersList: Order[] = [];
      let totalRevenue = 0, pendingCount = 0, confirmedCount = 0, deliveredCount = 0;
      snapshot.docs.forEach(docSnap => {
        const order = { ...docSnap.data(), id: docSnap.id } as Order;
        ordersList.push(order);
        if (['paid', 'pending_payment', 'pending_cash'].includes(order.status)) pendingCount++;
        else if (['confirmed', 'out_for_delivery'].includes(order.status)) confirmedCount++;
        else if (['delivered', 'completed'].includes(order.status)) { deliveredCount++; totalRevenue += order.totalAmount || 0; }
      });
      const actionable = ordersList.filter((order) => order.status === 'paid' || order.status === 'pending_cash');
      if (orderSnapshotInitialized.current) {
        const newlyArrived = actionable.filter((order) => !knownActionableOrderIds.current.has(order.id));
        if (newlyArrived.length) {
          setActiveTab('new');
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate([350, 120, 350, 120, 700]);
          }
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            const first = newlyArrived[0];
            new Notification('🔥 New OGas order — action required', {
              body: `${newlyArrived.length} new order(s). ${first.buyerName || 'A customer'} is waiting for your response.`,
              icon: '/ogas-icon.svg',
              tag: 'ogas-seller-new-orders',
              requireInteraction: true,
            });
          }
        }
      } else {
        orderSnapshotInitialized.current = true;
      }
      knownActionableOrderIds.current = new Set(actionable.map((order) => order.id));
      setOrders(ordersList);
      setStats({ total: ordersList.length, pending: pendingCount, confirmed: confirmedCount, delivered: deliveredCount, revenue: totalRevenue });
      setLoading(false);
    });
    return () => unsubscribe();
  }, [userId]);

  const updateOrderStatus = async (orderId: string, newStatus: string, kgDelivered?: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/order-status', { method: 'POST', headers, body: JSON.stringify({ orderId, status: newStatus, kgDelivered }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
    } catch (err: any) { alert(err.message || 'Failed to update order. Try again.'); }
  };

  const respondToOrder = async (order: Order, action: 'accept' | 'pass') => {
    if (respondingOrderId) return;
    if (action === 'pass') {
      const paid = order.paymentStatus === 'paid' || order.status === 'paid';
      const message = paid
        ? 'Passing on this paid order will request a refund to the buyer through Paystack. Continue?'
        : 'Pass on this cash order? The order will be cancelled and the buyer notified.';
      if (!window.confirm(message)) return;
    }
    setRespondingOrderId(order.id);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/seller-order-response', {
        method: 'POST',
        headers,
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'Could not update order.');
      if (action === 'accept') {
        setActiveTab('active');
      } else {
        alert(data.message || 'You passed on this order.');
      }
    } catch (err: any) {
      alert(err.message || 'Could not respond to this order. Please try again.');
    } finally {
      setRespondingOrderId(null);
    }
  };

  const unlockEscrow = async (orderId: string) => {
    const code = doorInputs[orderId];
    if (!code) { alert('Ask the buyer for the Door Code at the door.'); return; }
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/release-escrow', { method: 'POST', headers, body: JSON.stringify({ orderId, action: 'seller_code', doorCode: code }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
      alert('Door Code matched. Escrow is released to you.');
    } catch (err: any) { alert(err.message || 'Could not unlock escrow'); }
  };

  const confirmPaystack = async (order: Order) => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/verify-payment', { method: 'POST', headers, body: JSON.stringify({ orderId: order.id, reference: order.paystackRef || undefined }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Paystack has not confirmed this payment');
    } catch (err: any) { alert(err.message || 'Could not confirm payment'); }
  };

  const saveDeliveryFee = async () => {
    if (!deliveryFeeInput.trim()) {
      setDeliveryFeeNotice({ type: 'error', message: 'Enter a delivery fee. Use 0 if delivery is free.' });
      return;
    }
    const fee = Number(deliveryFeeInput);
    if (!Number.isFinite(fee) || fee < 0) {
      setDeliveryFeeNotice({ type: 'error', message: 'Enter a valid fee of ₦0 or more.' });
      return;
    }
    setSavingFee(true);
    setDeliveryFeeNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/seller-settings', { method: 'POST', headers, body: JSON.stringify({ deliveryFee: Math.floor(fee) }) });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        const savedFee = Number(data.deliveryFee ?? Math.floor(fee));
        setDeliveryFeeInput('');
        setDeliveryFeeNotice({ type: 'success', message: `Delivery fee saved: ₦${savedFee.toLocaleString()}. Set ₦0 for free delivery.` });
      } else {
        setDeliveryFeeNotice({ type: 'error', message: data.message || 'Could not save your delivery fee. Please try again.' });
      }
    } catch {
      setDeliveryFeeNotice({ type: 'error', message: 'Network error. Check your connection and try again.' });
    } finally {
      setSavingFee(false);
    }
  };

  const markCashCollected = async (orderId: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/cash-collected', { method: 'POST', headers, body: JSON.stringify({ orderId }) });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        setOrders((prev: any[]) => prev.map((o: any) => (o.id === orderId ? { ...o, cashCollected: true } : o)));
      } else {
        alert(data.message || 'Could not update');
      }
    } catch {
      alert('Network error — try again');
    }
  };

  const recordWalkin = async () => {
    const kg = Number(walkinKg);
    const total = Math.round(Number(walkinTotal));
    if (!kg || kg <= 0 || !total || total <= 0) {
      alert('Enter kg weighed and total amount collected');
      return;
    }
    if (walkinPaymentType === 'transfer' && !walkinTransferConfirmed) {
      alert('Confirm that the bank transfer has entered your shop account before recording this sale.');
      return;
    }
    setSavingWalkin(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/walkin-sale', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          kg,
          totalAmount: total,
          buyerPhone: walkinPhone,
          paymentType: walkinPaymentType,
          confirmPaymentReceived: walkinPaymentType === 'transfer' && walkinTransferConfirmed,
          clientSaleId: walkinClientSaleId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success && data.receiptUrl) {
        setWalkinReceiptUrl(data.receiptUrl);
        setReceiptCopyStatus('');
        alert('Walk-in sale recorded — receipt #' + data.shortId);
        setWalkinKg('');
        setWalkinTotal('');
        setWalkinPhone('');
        setWalkinPaymentType('cash');
        setWalkinTransferConfirmed(false);
        if (typeof data.kgInStock === 'number') {
          setStock(data.kgInStock);
          setStockBase(data.kgInStock);
          setStockDirty(false);
        }
        setWalkinClientSaleId(newWalkinSaleId());
      } else {
        alert(data.message || 'Could not record sale');
      }
    } catch {
      alert('Network error — try again');
    } finally {
      setSavingWalkin(false);
    }
  };

  const completeCash = async (orderId: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/release-escrow', { method: 'POST', headers, body: JSON.stringify({ orderId, action: 'cash' }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
    } catch (err: any) { alert(err.message || 'Could not complete cash order'); }
  };

  const liveStatus = (order: Order) =>
    order.paymentStatus === 'paid' && ['pending_payment', 'pending'].includes(order.status) ? 'paid' : order.status;

  const filtered = orders.filter(o => {
    const st = liveStatus(o);
    if (activeTab === 'new') return ['pending_payment', 'paid', 'pending', 'pending_cash'].includes(st);
    if (activeTab === 'active') return ['confirmed', 'out_for_delivery'].includes(st);
    return ['delivered', 'completed'].includes(st);
  });

  const statusLabel: Record<string, string> = {
    expired: 'Expired — payment not completed',
    pending_payment: 'Awaiting Payment', pending_cash: 'Cash — confirm when paid', paid: 'Paid — Accept Order',
    confirmed: 'Confirmed — Deliver', out_for_delivery: 'Out for Delivery', delivered: 'Delivered', completed: 'Completed'
  };
  const nextAction: Record<string, { label: string; icon: any }> = {
    paid: { label: 'ACCEPT ORDER', icon: CheckCircle },
    pending_cash: { label: 'ACCEPT CASH ORDER', icon: CheckCircle },
  };

  /* --- Seller Level (Moniepoint-style progression) --- */
  const hasProfile = !!sellerData?.businessName;
  const hasLocation = !!(sellerData?.location?.lat ?? sellerData?.lat);
  const hasPhotos = !!(sellerData?.photos?.front || sellerData?.shopPhotoUrl);
  const hasBank = !!(sellerData?.gates?.bankLinked || sellerData?.bankLocked || sellerData?.bankCode);
  const approved = !!(sellerData?.isApproved || sellerData?.verified || sellerData?.isVerified || sellerData?.status === 'approved');
  const badge = getSellerBadge(sellerData, stats.delivered);
  const sellerLevel = hasBank ? 4 : hasPhotos ? 3 : hasLocation ? 2 : hasProfile ? 1 : 0;
  const LEVEL_NAMES = ['STARTER', 'PROFILED', 'LOCATED', 'VERIFIED', 'PAYOUT-READY'];
  const levelCta = sellerLevel < 3
    ? { href: '/seller/register', label: 'Continue setup →' }
    : sellerLevel === 3
    ? { href: '/seller/bank', label: 'Link payout → Level 4' }
    : null;

  return (
    <div className="min-h-screen w-full max-w-5xl mx-auto pb-10" style={{ background: '#f4f6f8', paddingTop: 'env(safe-area-inset-top)' }}>

      {/* ===== STORE HEADER ===== */}
      <div className="px-4 pt-4 pb-5 rounded-b-3xl" style={{ background: `linear-gradient(135deg, ${NAVY}, #1e4078)` }}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <img src="/ogas-icon.svg" alt="OGas" className="w-11 h-11 rounded-full bg-white object-cover" />
            <div>
              <h1 className="text-white font-extrabold text-[16px] leading-tight">{sellerData?.businessName || 'My Store'}</h1>
              <p className="text-[10px]" style={{ color: '#8fa6c9' }}>{sellerData?.address || ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/chat" className="p-2" aria-label="Messages"><MessageSquare size={18} color="#fff" /></Link>
            <button onClick={() => { window.location.href = '/'; }} className="p-2" aria-label="Exit"><LogOut size={18} color="#8fa6c9" /></button>
          </div>
        </div>

        {/* OPEN / CLOSED — the big switch */}
        <button onClick={toggleOpen}
          className="w-full flex items-center justify-between rounded-2xl px-4 py-3.5"
          style={{ background: isOpen ? 'rgba(15,169,88,.18)' : 'rgba(231,76,60,.15)', border: `1.5px solid ${isOpen ? '#0fa958' : '#e74c3c'}` }}>
          <span className="flex items-center gap-2.5">
            <Power size={18} color={isOpen ? '#0fa958' : '#e74c3c'} />
            <span className="text-left">
              <span className="block text-white font-extrabold text-[15px]">{isOpen ? 'STORE OPEN' : 'STORE CLOSED'}</span>
              <span className="block text-[9.5px]" style={{ color: '#9fb4d8' }}>{isOpen ? 'Customers can see and order from you' : 'You are hidden from the marketplace'}</span>
            </span>
          </span>
          <span className="w-12 h-7 rounded-full relative transition-colors" style={{ background: isOpen ? '#0fa958' : '#5b616b' }}>
            <span className="absolute top-1 w-5 h-5 rounded-full bg-white transition-all" style={{ left: isOpen ? 26 : 4 }} />
          </span>
        </button>
      </div>

      <SellerNotificationSetup sellerId={userId} />
      {orders.some((order) => order.status === 'paid' || order.status === 'pending_cash') && (
        <div className="mx-4 mt-3 rounded-2xl p-4 flex items-center justify-between gap-3"
          style={{ background: '#fff0e8', border: '1.5px solid #f5b18e' }} role="alert">
          <div>
            <p className="text-[12px] font-black" style={{ color: '#9a3412' }}>ORDERS WAITING FOR YOUR DECISION</p>
            <p className="text-[11px] mt-1" style={{ color: '#7c2d12' }}>
              {orders.filter((order) => order.status === 'paid' || order.status === 'pending_cash').length} order(s) need you to accept or pass.
            </p>
          </div>
          <button type="button" onClick={() => setActiveTab('new')}
            className="shrink-0 rounded-xl px-3 py-2.5 text-[11px] font-extrabold text-white"
            style={{ background: '#c2410c' }}>VIEW NOW</button>
        </div>
      )}

      <div className="px-4 pt-3">
        <Link href="/seller/sales-book" className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm border border-slate-100">
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: '#e7f7f7' }}><Banknote size={20} color={TEAL} /></span>
            <span><span className="block text-[13px] font-extrabold" style={{ color: NAVY }}>SALES BOOK</span><span className="block text-[10px]" style={{ color: '#8a8f98' }}>Daily sales, kg sold and downloadable records</span></span>
          </span>
          <span className="text-sm font-black" style={{ color: TEAL }}>OPEN →</span>
        </Link>
      </div>

      {/* ===== SELLER LEVEL ===== */}
      <div className="px-4 pt-3">
        <div className="bg-white rounded-2xl p-4 flex items-center gap-4" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
          {/* progress ring */}
          <div className="relative shrink-0" style={{ width: 64, height: 64 }}>
            <svg width="64" height="64" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="#e6e9ee" strokeWidth="7" />
              <circle
                cx="32" cy="32" r="26" fill="none"
                stroke={sellerLevel >= 4 ? '#0fa958' : TEAL}
                strokeWidth="7" strokeLinecap="round"
                strokeDasharray={`${(sellerLevel / 4) * 163.4} 163.4`}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[15px] font-black leading-none" style={{ color: NAVY }}>{sellerLevel}</span>
              <span className="text-[7px] font-bold" style={{ color: '#8a8f98' }}>of 4</span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[12px] font-extrabold" style={{ color: NAVY }}>
                Level {sellerLevel} · {LEVEL_NAMES[sellerLevel]}
              </p>
              {approved && <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full" style={{ background: '#e7f9ee', color: '#0fa958' }}>🎖 APPROVED</span>}
            </div>
            <p className="text-[10px] mt-0.5" style={{ color: '#8a8f98' }}>
              {sellerLevel >= 4
                ? 'Top level — payouts active. Keep the orders flowing.'
                : sellerLevel === 3
                ? 'One step left — link your payout account to receive money.'
                : 'Finish setup to start receiving orders.'}
            </p>
            {levelCta && (
              <Link href={levelCta.href}
                className="inline-block mt-2 text-[10.5px] font-extrabold px-3 py-1.5 rounded-lg text-white"
                style={{ background: TEAL }}>
                {levelCta.label}
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="px-4 pt-3 space-y-3">
          <div className="rounded-2xl p-4 bg-white" style={{ boxShadow: '0 1px 3px rgba(20,30,50,.06)' }}>
            <div className="flex items-center gap-2 mb-1">
              <Truck size={16} color={TEAL} />
              <span className="font-extrabold text-[13px]" style={{ color: NAVY }}>DELIVERY FEE</span>
            </div>
            <p className="text-[10.5px] font-semibold mb-2" style={{ color: '#8a8f98' }}>
              Current: <b style={{ color: NAVY }}>{String.fromCharCode(8358)}{Number(sellerData?.deliveryFee ?? 500).toLocaleString()}</b> per delivery. Enter 0 = free delivery.
            </p>
            {deliveryFeeNotice && (
              <div role="status" aria-live="polite" className="mb-3 rounded-xl px-3 py-2.5 text-xs font-semibold"
                style={deliveryFeeNotice.type === 'success'
                  ? { background: '#e7f9ee', color: '#087a3d', border: '1px solid #b7e8cd' }
                  : { background: '#fff4e0', color: '#9a4b00', border: '1px solid #f0d48a' }}>
                {deliveryFeeNotice.message}
              </div>
            )}
            <div className="flex gap-2">
              <input type="number" min={0} step={1} inputMode="numeric" value={deliveryFeeInput} onChange={(e) => { setDeliveryFeeInput(e.target.value); setDeliveryFeeNotice(null); }}
                placeholder="Delivery fee (₦)" aria-label="Delivery fee in naira" className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-[12.5px] outline-none"
                style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }} />
              <button onClick={saveDeliveryFee} disabled={savingFee}
                className="shrink-0 px-4 text-white font-bold text-[12px] rounded-xl disabled:opacity-50" style={{ background: TEAL }}>
                {savingFee ? 'Saving...' : 'SAVE'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl p-4 bg-white" style={{ boxShadow: '0 1px 3px rgba(20,30,50,.06)' }}>
            <div className="flex items-center gap-2 mb-1">
              <Banknote size={16} color={TEAL} />
              <span className="font-extrabold text-[13px]" style={{ color: NAVY }}>WEIGH & FILL — WALK-IN SALE</span>
            </div>
            <p className="text-[10.5px] font-semibold mb-2" style={{ color: '#8a8f98' }}>
              Record every over-the-counter refill. Enter what the scale show and the cash collected.
            </p>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <input type="number" min={0} step="0.01" inputMode="decimal" value={walkinKg} onChange={(e) => setWalkinKg(e.target.value)}
                placeholder="Weight (kg)" aria-label="Weight in kilograms" className="min-w-0 w-full rounded-xl px-3 py-2.5 text-[12.5px] outline-none"
                style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }} />
              <input type="number" min={0} inputMode="numeric" value={walkinTotal} onChange={(e) => setWalkinTotal(e.target.value)}
                placeholder="Amount (₦)" aria-label="Amount collected in naira" className="min-w-0 w-full rounded-xl px-3 py-2.5 text-[12.5px] outline-none"
                style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }} />
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <select
                value={walkinPaymentType}
                onChange={(e) => {
                  setWalkinPaymentType(e.target.value as 'cash' | 'transfer');
                  setWalkinTransferConfirmed(false);
                }}
                aria-label="Walk-in payment method"
                className="w-full rounded-xl px-3 py-2.5 text-[12.5px] outline-none"
                style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }}
              >
                <option value="cash">Cash payment</option>
                <option value="transfer">Bank transfer</option>
              </select>
            </div>
            {walkinPaymentType === 'transfer' && (
              <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-100 p-3 mb-2 text-[11px] font-semibold text-amber-900">
                <input type="checkbox" checked={walkinTransferConfirmed}
                  onChange={(e) => setWalkinTransferConfirmed(e.target.checked)} className="mt-0.5" />
                I confirm the transfer has entered my shop's bank account.
              </label>
            )}
            <label className="block text-[10px] font-bold mb-1.5" style={{ color: '#5b616b' }}>BUYER PHONE <span className="font-normal normal-case">(optional)</span></label>
            <input type="tel" inputMode="tel" value={walkinPhone} onChange={(e) => setWalkinPhone(e.target.value)}
              placeholder="e.g. 08012345678"
              className="w-full min-w-0 rounded-xl px-3 py-2.5 text-[12.5px] outline-none mb-1"
              style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }} />
            <p className="text-[10px] mb-2" style={{ color: '#8a8f98' }}>Add the buyer’s number to support Gas Points attribution.</p>
            <button onClick={recordWalkin} disabled={savingWalkin}
              className="w-full py-3 text-white font-extrabold text-[13px] rounded-xl disabled:opacity-50"
              style={{ background: NAVY }}>
              {savingWalkin ? 'Recording...' : 'RECORD SALE'}
            </button>
            {walkinReceiptUrl && (
              <div className="mt-3 rounded-xl p-3" style={{ background: '#e8f7f7' }}>
                <p className="text-xs font-bold mb-2" style={{ color: NAVY }}>
                  Walk-in receipt is ready
                </p>
                <a
                  href={walkinReceiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center rounded-lg py-2.5 text-sm font-bold text-white"
                  style={{ background: TEAL }}
                >
                  OPEN CUSTOMER RECEIPT
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(walkinReceiptUrl);
                      setReceiptCopyStatus('Receipt link copied successfully.');
                    } catch {
                      setReceiptCopyStatus(
                        'Copy failed. Open the receipt and copy its address.'
                      );
                    }
                  }}
                  className="w-full mt-2 text-xs font-semibold py-2"
                  style={{ color: NAVY }}
                >
                  COPY RECEIPT LINK
                </button>
                {receiptCopyStatus && (
                  <p className="mt-2 text-center text-xs font-semibold" role="status"
                    style={{ color: NAVY }}>
                    {receiptCopyStatus}
                  </p>
                )}
              </div>
            )}
          </div>

          <ProveYourShopCard uid={userId} photoUrl={sellerData?.photos?.front || sellerData?.shopPhotoUrl} />
          {badge && (
            <SellerVerifiedCard
              businessName={sellerData?.businessName || 'My Store'}
              sellerId={userId}
              tier={badge.tier}
              completedOrders={badge.completedOrders}
              nextTier={badge.nextTier}
              ordersToNext={badge.ordersToNext}
            />
          )}
      </div>

      {/* ===== INVENTORY PANEL ===== */}
      <div className="px-4 -mt-0 pt-3">
        <div className="bg-white rounded-2xl p-4" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
          <div className="text-[10px] font-extrabold tracking-wider mb-3" style={{ color: '#5b616b' }}>MY INVENTORY</div>

          <label className="block text-[11px] font-bold mb-1.5" style={{ color: NAVY }}>Price per kg</label>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-[18px] font-black" style={{ color: NAVY }}>₦</span>
            <input type="number" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)}
              className="flex-1 text-[22px] font-black rounded-xl px-3 py-2.5 outline-none"
              style={{ color: NAVY, background: '#f4f6f8', border: '1.5px solid #e6e9ee' }} placeholder="1350" />
          </div>

          <label className="block text-[11px] font-bold mb-1.5" style={{ color: NAVY }}>Gas in stock (kg)</label>
          <div className="flex items-center gap-3 mb-4">
            <button onClick={() => { setStock(Math.max(0, stock - 5)); setStockDirty(true); }}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: NAVY }}><Minus size={16} /></button>
            <div className="flex-1 text-center">
              <span className="text-[26px] font-black" style={{ color: TEAL }}>{stock}</span>
              <span className="text-[11px] font-bold ml-1" style={{ color: '#8a8f98' }}>kg</span>
            </div>
            <button onClick={() => { setStock(stock + 5); setStockDirty(true); }}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: TEAL }}><Plus size={16} /></button>
          </div>

          <button onClick={saveInventory} disabled={saving}
            className="w-full text-white font-extrabold text-[13px] py-3.5 rounded-xl flex items-center justify-center gap-2"
            style={{ background: savedFlash ? '#0fa958' : NAVY, boxShadow: '0 4px 10px rgba(22,48,94,.25)' }}>
            <Save size={15} /> {saving ? 'Saving…' : savedFlash ? '✓ Saved — Live on marketplace' : 'SAVE CHANGES'}
          </button>
        </div>
      </div>

      {/* ===== SHOP QR + WALK-IN SALE ===== */}
      <div className="px-4 mt-3 space-y-2">
        <Link href="/seller/qr"
          className="flex items-center justify-between bg-white rounded-2xl px-4 py-3.5"
          style={{ color: NAVY, boxShadow: '0 2px 8px rgba(20,30,50,.06)', border: '1.5px solid #d8e3ef' }}>
          <span className="flex items-center gap-3">
            <QrCode size={23} color={TEAL} />
            <span>
              <span className="block text-[13px] font-extrabold">My shop QR code</span>
              <span className="block text-[10px] mt-0.5" style={{ color: '#8a8f98' }}>Print for cylinders, counters and walk-in buyers</span>
            </span>
          </span>
          <span className="text-[18px]" style={{ color: '#c3cbd4' }}>›</span>
        </Link>
      </div>

      {/* ===== STATS ===== */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 mt-3">
        <StatCard value={stats.total} label="Total" color={NAVY} />
        <StatCard value={stats.pending} label="New" color="#e6a700" />
        <StatCard value={stats.confirmed} label="Active" color={TEAL} />
        <StatCard value={`₦${(stats.revenue / 1000).toFixed(0)}k`} label="Earned" color="#0fa958" />
      </div>

      {/* ===== PAYOUT ===== */}
      <div className="px-4 mt-3 space-y-2">
        <Link href="/seller/bank"
          className="flex items-center justify-center gap-2 w-full py-3 rounded-xl text-[12px] font-bold"
          style={{ background: '#e7f9ee', color: '#0fa958', border: '1.5px solid #b7e8cd' }}>
          <Banknote size={15} /> Set Payout Account
        </Link>
      </div>

      {/* ===== ORDER TABS ===== */}
      <div className="px-4 mt-4 mb-3">
        <div className="flex gap-1.5 bg-white rounded-xl p-1" style={{ boxShadow: '0 1px 3px rgba(20,30,50,.06)' }}>
          {(['new', 'active', 'completed'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className="flex-1 py-2 rounded-lg text-[11px] font-bold transition"
              style={activeTab === tab
                ? { background: NAVY, color: '#fff' }
                : { color: '#8a8f98' }}>
              {tab === 'new' ? 'New' : tab === 'active' ? 'Active' : 'Done'}
              {tab === 'new' && stats.pending > 0 && (
                <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded-full text-white" style={{ background: '#e74c3c' }}>{stats.pending}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ===== ORDERS ===== */}
      <div className="px-4 space-y-3">
        {loading ? (
          <div className="text-center py-8 text-[12px]" style={{ color: '#8a8f98' }}>Loading orders…</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl">
            <Package size={40} style={{ color: '#d3dbe3' }} className="mx-auto mb-3" />
            <p className="text-[12px] font-bold" style={{ color: NAVY }}>No {activeTab} orders</p>
            {activeTab === 'new' && <p className="text-[11px] mt-1" style={{ color: '#8a8f98' }}>New orders appear here the moment customers pay</p>}
          </div>
        ) : filtered.map(order => {
          const st = liveStatus(order);
          const act = nextAction[st];
          return (
            <div key={order.id} className="bg-white rounded-2xl overflow-hidden" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
              <div className="p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] font-extrabold px-2 py-1 rounded-full"
                      style={st === 'delivered' || st === 'completed'
                        ? { background: '#e7f9ee', color: '#0fa958' }
                        : { background: '#fff4e0', color: '#b35400' }}>
                      {statusLabel[st] || st}
                    </span>
                    <span className="text-[10px]" style={{ color: '#8a8f98' }}>
                      {order.createdAt?.toDate?.().toLocaleDateString?.() || 'Recent'}
                    </span>
                  </div>
                  <span className="font-black text-[14px]" style={{ color: NAVY }}>₦{order.totalAmount?.toLocaleString()}</span>
                </div>

                <div className="space-y-1 text-[11.5px]" style={{ color: '#5b616b' }}>
                  <div className="flex items-center gap-2">
                    <Flame size={12} color={TEAL} />
                    {order.items?.map((item: any, i) => (
                      <span key={i}>{item.quantity}x {item.size}kg</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin size={12} color={NAVY} />
                    <span className="truncate">{order.deliveryType === 'pickup' ? 'Customer will pickup' : (order.buyerAddress || 'No address')}</span>
                  </div>
                  {order.buyerPhone && <div className="text-[10.5px]" style={{ color: '#8a8f98' }}>☎ {order.buyerPhone}</div>}
                </div>

                {act && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button onClick={() => respondToOrder(order, 'accept')} disabled={respondingOrderId === order.id}
                      className="w-full text-white font-black text-[12px] py-3.5 rounded-xl flex items-center justify-center gap-2 disabled:opacity-60"
                      style={{ background: TEAL, boxShadow: '0 3px 8px rgba(18,165,176,.35)' }}>
                      {respondingOrderId === order.id ? 'PLEASE WAIT…' : <><act.icon size={16} /> ACCEPT</>}
                    </button>
                    <button onClick={() => respondToOrder(order, 'pass')} disabled={respondingOrderId === order.id}
                      className="w-full font-black text-[12px] py-3.5 rounded-xl disabled:opacity-60"
                      style={{ background: '#fff1f0', color: '#b42318', border: '1px solid #f2c5c2' }}>
                      PASS ORDER
                    </button>
                  </div>
                )}

                {st === 'confirmed' && (
                  <>
                    <button onClick={() => { setWeighOrder(order); setWeighKg(''); }}
                      className="mt-3 w-full text-white font-black text-[14px] py-3.5 rounded-xl flex items-center justify-center gap-2"
                      style={{ background: TEAL, boxShadow: '0 3px 8px rgba(18,165,176,.35)' }}>
                      ⚖️ Weigh &amp; Fill — Walk-in
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'out_for_delivery')}
                      className="mt-2 w-full font-bold text-[12px] py-2.5 rounded-xl flex items-center justify-center gap-1.5"
                      style={{ background: '#fff', color: NAVY, border: '1.5px solid #c9d6e8' }}>
                      <Truck size={13} /> Out for Delivery (optional)
                    </button>
                  </>
                )}

                {st === 'out_for_delivery' && (
                  <button onClick={() => { setWeighOrder(order); setWeighKg(''); }}
                    className="mt-3 w-full text-white font-black text-[14px] py-3.5 rounded-xl flex items-center justify-center gap-2"
                    style={{ background: TEAL, boxShadow: '0 3px 8px rgba(18,165,176,.35)' }}>
                    ⚖️ Weigh &amp; Fill — Delivered
                  </button>
                )}
              </div>

              {(st === 'pending_payment' || st === 'pending') && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <p className="text-[10px]" style={{ color: '#b35400' }}>Paystack has the charge but this order is not marked paid yet. Tap once to confirm.</p>
                  <button onClick={() => confirmPaystack(order)}
                    className="w-full text-white font-extrabold text-[13px] py-3 rounded-xl" style={{ background: NAVY }}>
                    Confirm payment
                  </button>
                </div>
              )}
              {Number(order.cashBalance) > 0 && (
                <div className="mt-2 rounded-xl p-2.5" style={{ background: order.cashCollected ? '#e8f8f0' : '#fff7ed', border: '1.5px solid #fed7aa' }}>
                  <div className="flex justify-between text-[12px] font-extrabold" style={{ color: NAVY }}>
                    <span>Collect cash on delivery</span>
                    <span>{String.fromCharCode(8358)}{Number(order.cashBalance).toLocaleString()}</span>
                  </div>
                  <button
                    onClick={() => markCashCollected(order.id)}
                    disabled={!!order.cashCollected}
                    className="w-full mt-1.5 py-2 rounded-xl text-[12px] font-extrabold text-white disabled:opacity-60"
                    style={{ background: order.cashCollected ? '#22c55e' : NAVY }}
                  >
                    {order.cashCollected ? 'Cash collected' : 'Mark cash collected'}
                  </button>
                </div>
              )}
              {Number(order.cashBalance) > 0 && (
                <div className="mt-2 rounded-xl p-2.5" style={{ background: order.cashCollected ? '#e8f8f0' : '#fff7ed', border: '1.5px solid #fed7aa' }}>
                  <div className="flex justify-between text-[12px] font-extrabold" style={{ color: NAVY }}>
                    <span>Collect cash on delivery</span>
                    <span>{String.fromCharCode(8358)}{Number(order.cashBalance).toLocaleString()}</span>
                  </div>
                  <button
                    onClick={() => markCashCollected(order.id)}
                    disabled={!!order.cashCollected}
                    className="w-full mt-1.5 py-2 rounded-xl text-[12px] font-extrabold text-white disabled:opacity-60"
                    style={{ background: order.cashCollected ? '#22c55e' : NAVY }}
                  >
                    {order.cashCollected ? 'Cash collected' : 'Mark cash collected'}
                  </button>
                </div>
              )}

              {st === 'pending_cash' && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <p className="text-[10px]" style={{ color: '#8a8f98' }}>Cash order. Confirm only after you have the money in hand.</p>
                  <button onClick={() => completeCash(order.id)}
                    className="w-full text-white font-bold text-[12px] py-2.5 rounded-xl" style={{ background: '#0fa958' }}>
                    Customer paid cash
                  </button>
                </div>
              )}

              {['paid', 'confirmed', 'out_for_delivery', 'delivered'].includes(st) && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <p className="text-[10px] flex items-center gap-1" style={{ color: '#8a8f98' }}>
                    <KeyRound size={11} /> Ask the buyer for the Door Code — that is how you get paid.
                  </p>
                  <div className="flex gap-2">
                    <input value={doorInputs[order.id] || ''}
                      onChange={(e) => setDoorInputs({ ...doorInputs, [order.id]: e.target.value.toUpperCase() })}
                      placeholder="DOOR CODE"
                      className="flex-1 rounded-xl px-3 py-2.5 text-[12px] tracking-[0.25em] uppercase outline-none"
                      style={{ background: '#f4f6f8', border: '1.5px solid #e6e9ee', color: NAVY }} />
                    <button onClick={() => unlockEscrow(order.id)}
                      className="px-5 text-white font-bold rounded-xl text-[12px]" style={{ background: '#0fa958' }}>
                      Unlock
                    </button>
                  </div>
                </div>
              )}

              <div className="px-3.5 pb-3.5">
                <ChatButton orderId={order.id} label="Message buyer" />
              </div>

              {st === 'completed' && (
                <div className="px-3.5 pb-3.5 flex items-center justify-center gap-2 text-[11px] font-bold" style={{ color: '#0fa958' }}>
                  <Star size={12} fill="currentColor" /> Order Completed
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ===== WEIGH & FILL MODAL ===== */}
      {weighOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(10,25,40,.55)' }} onClick={() => setWeighOrder(null)}>
          <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full mx-auto mb-4" style={{ background: '#dde4ea' }} />
            <h3 className="font-black text-[16px] mb-1" style={{ color: NAVY }}>⚖️ Weigh &amp; Fill</h3>
            <p className="text-[11px] mb-4" style={{ color: '#8a8f98' }}>
              Ordered: {weighOrder.items?.map((i: any) => `${i.quantity}x ${i.size}kg`).join(', ') || (weighOrder.gasSize ? `${weighOrder.gasSize}kg` : '—')} — enter what your scale shows. The buyer sees this number on their receipt.
            </p>
            <label className="block text-[10px] font-extrabold uppercase tracking-wider mb-1.5" style={{ color: TEAL }}>KG on scale</label>
            <input
              type="number" inputMode="decimal" step="0.01"
              value={weighKg}
              onChange={(e) => setWeighKg(e.target.value)}
              placeholder="e.g. 12.55"
              autoFocus
              className="w-full rounded-xl px-4 py-3.5 text-[22px] font-black outline-none mb-3"
              style={{ background: '#f4f6f8', border: '2px solid #e6e9ee', color: NAVY }}
            />
            <button
              onClick={async () => {
                if (!weighKg || Number(weighKg) <= 0) { alert('Enter the kg on the scale'); return; }
                await updateOrderStatus(weighOrder.id, 'delivered', weighKg);
                setWeighOrder(null);
              }}
              className="w-full text-white font-black text-[15px] py-4 rounded-xl"
              style={{ background: TEAL, boxShadow: '0 4px 12px rgba(18,165,176,.4)' }}>
              Confirm {weighKg ? `${weighKg}kg` : 'kg'} — Mark Delivered
            </button>
            <button onClick={() => setWeighOrder(null)} className="w-full text-center text-[11px] font-bold py-3" style={{ color: '#8a8f98' }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ===== FOOTER LINKS ===== */}
      <div className="px-4 mt-6 space-y-2">
        <Link href="/profile" className="flex items-center justify-between bg-white rounded-xl px-4 py-3 text-[11.5px] font-bold" style={{ color: '#5b616b', boxShadow: '0 1px 3px rgba(20,30,50,.06)' }}>
          View Public Profile <span style={{ color: '#c3cbd4' }}>›</span>
        </Link>
        <button onClick={refreshStore} className="w-full text-center text-[10.5px] py-2" style={{ color: '#8a8f98' }}>↻ Refresh store data</button>
      </div>
    </div>
  );
}

function StatCard({ value, label, color }: { value: string | number; label: string; color: string }) {
  return (
    <div className="bg-white rounded-xl p-2.5 text-center" style={{ boxShadow: '0 1px 3px rgba(20,30,50,.06)' }}>
      <p className="text-[15px] font-black" style={{ color }}>{value}</p>
      <p className="text-[9px] font-bold" style={{ color: '#8a8f98' }}>{label}</p>
    </div>
  );
}
