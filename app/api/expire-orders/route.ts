import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { settleVerifiedPayment } from '../../../lib/gas-points-settlement';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Expire only after checking Paystack's authoritative transaction state.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) return NextResponse.json({ success: false, message: 'Payment not configured' }, { status: 500 });
    const body = await req.json().catch(() => ({}));
    const rawOrderIds: unknown[] = Array.isArray(body.orderIds) ? body.orderIds : [];
    const orderIds = rawOrderIds.reduce<string[]>((ids, id) => {
      if (typeof id === 'string' && id.length > 0 && !ids.includes(id) && ids.length < 50) ids.push(id);
      return ids;
    }, []);
    let expiredCount = 0;
    let settledCount = 0;

    for (const id of orderIds) {
      try {
        const ref = adminDb.collection('orders').doc(id);
        const snap = await ref.get();
        if (!snap.exists) continue;
        const order = snap.data()!;
        if (order.buyerId !== user.uid && order.sellerId !== user.uid) continue;
        if (order.paymentStatus !== 'pending' || order.status !== 'pending_payment') continue;
        const expiry = order.expiresAt?.toMillis
          ? order.expiresAt.toMillis()
          : (order.expiresAt ? new Date(order.expiresAt).getTime() : 0);
        const updated = order.updatedAt?.toMillis
          ? order.updatedAt.toMillis()
          : new Date(order.updatedAt || 0).getTime();
        const stale = expiry ? expiry < Date.now() : updated < Date.now() - 30 * 60 * 1000;
        const reference = String(order.paystackRef || '');
        if (!stale || !reference) continue;

        const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${secret}` },
        });
        const verified = await response.json();
        if (!response.ok || !verified.status || verified.data?.reference !== reference ||
            verified.data?.metadata?.orderId !== id) continue;

        if (verified.data.status === 'success') {
          const expectedNaira = Number(order.chargedAmount ?? order.totalAmount ?? order.total ?? order.totalPrice ?? 0);
          const result = await settleVerifiedPayment(adminDb, {
            orderId: id,
            reference,
            paidKobo: Number(verified.data.amount),
            expectedKobo: Math.round(expectedNaira * 100),
            via: 'api',
            customerEmail: verified.data.customer?.email || null,
          });
          if (result.status === 'settled' || result.status === 'points_review' || result.status === 'already_paid') settledCount += 1;
          continue;
        }
        if (verified.data.status !== 'abandoned' && verified.data.status !== 'failed') continue;

        const didExpire = await adminDb.runTransaction(async (tx) => {
          const latest = await tx.get(ref);
          if (!latest.exists) return false;
          const current = latest.data()!;
          if (current.paymentStatus !== 'pending' || current.status !== 'pending_payment' ||
              current.paystackRef !== reference) return false;
          const points = Math.max(0, Math.floor(Number(current.pointsReserved ?? current.pointsRedeemed) || 0));
          const buyerRef = current.buyerId ? adminDb.collection('users').doc(current.buyerId) : null;
          const buyer = buyerRef ? await tx.get(buyerRef) : null;
          if (current.pointsReservationStatus === 'reserved' && buyerRef && points > 0) {
            const reserved = Math.max(0, Math.floor(Number(buyer?.data()?.gasPointsReserved) || 0));
            tx.set(buyerRef, { gasPointsReserved: Math.max(0, reserved - points) }, { merge: true });
          }
          tx.update(ref, {
            status: 'expired',
            paymentStatus: 'expired',
            escrowStatus: 'expired',
            pointsReservationStatus: current.pointsReservationStatus === 'reserved' || current.pointsReservationStatus === 'none' ? 'released' : current.pointsReservationStatus,
            pointsReserved: 0,
            pointsReservationReleasedAt: new Date(),
            pointsReservationReleaseReason: 'paystack_' + verified.data.status,
            expiredAt: new Date(),
            updatedAt: new Date(),
          });
          return true;
        });
        if (didExpire) expiredCount += 1;
      } catch (error) {
        console.error('expire failed for', id, error);
      }
    }
    return NextResponse.json({ success: true, expired: expiredCount, settled: settledCount });
  } catch (error) {
    console.error('expire orders error:', error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
