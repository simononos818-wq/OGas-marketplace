import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { notifyPaidEscrow } from '../../../lib/escrow';
import { postSystemMessage } from '../../../lib/chat-server';
import { settleVerifiedPayment } from '../../../lib/gas-points-settlement';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const bodyRef = typeof body.reference === 'string' ? body.reference.trim() : '';
    if (!orderId && !bodyRef) return NextResponse.json({ success: false, message: 'Missing orderId or reference' }, { status: 400 });

    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) return NextResponse.json({ success: false, message: 'Paystack not configured' }, { status: 500 });

    let resolvedOrderId = orderId;
    if (!resolvedOrderId && bodyRef) {
      const peekRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(bodyRef)}`, {
        headers: { Authorization: `Bearer ${secret}` },
      });
      const peek = await peekRes.json();
      resolvedOrderId = String(peek.data?.metadata?.orderId || '');
    }
    if (!resolvedOrderId) return NextResponse.json({ success: false, message: 'Could not link this payment to an order' }, { status: 400 });

    const orderRef = adminDb.collection('orders').doc(resolvedOrderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    const order = orderSnap.data()!;
    if (order.buyerId !== user.uid && order.sellerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    }
    const storedReference = String(order.paystackRef || '');
    if (!storedReference || (bodyRef && bodyRef !== storedReference)) {
      return NextResponse.json({ success: false, message: 'Payment reference does not match this order' }, { status: 400 });
    }

    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(storedReference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await res.json();
    if (!res.ok || !data.status || data.data?.status !== 'success') {
      return NextResponse.json({ success: false, message: data.message || 'Paystack has not confirmed this payment' }, { status: 400 });
    }
    if (data.data?.reference !== storedReference || data.data?.metadata?.orderId !== resolvedOrderId) {
      return NextResponse.json({ success: false, message: 'Verified payment does not match this order' }, { status: 400 });
    }

    const paidKobo = Number(data.data.amount);
    const expectedNaira = Number(order.chargedAmount ?? order.totalAmount ?? order.total ?? order.totalPrice ?? 0);
    const expectedKobo = Math.round(expectedNaira * 100);
    const settlement = await settleVerifiedPayment(adminDb, {
      orderId: resolvedOrderId,
      reference: storedReference,
      paidKobo,
      expectedKobo,
      via: 'api',
      customerEmail: data.data.customer?.email || null,
    });
    if (settlement.status === 'reference_mismatch' || settlement.status === 'amount_mismatch') {
      return NextResponse.json({ success: false, message: 'Verified payment does not match the order amount or reference' }, { status: 400 });
    }
    if (settlement.status === 'missing_order') {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }

    // GasBack remains separately idempotent; payment settlement and redemption
    // are already committed together by settleVerifiedPayment.
    if (!order.pointsEarned && order.buyerId && expectedNaira > 0) {
      const buyerRef = adminDb.collection('users').doc(order.buyerId);
      await adminDb.runTransaction(async (tx) => {
        const currentOrder = await tx.get(orderRef);
        if (currentOrder.data()?.pointsEarned) return;
        const earn = Math.min(500, Math.floor(expectedNaira * 0.02));
        const buyer = await tx.get(buyerRef);
        const balance = Math.max(0, Math.floor(Number(buyer.data()?.gasPoints) || 0));
        tx.update(orderRef, { pointsEarned: true, pointsEarnedCount: earn });
        if (earn > 0) {
          tx.set(buyerRef, { gasPoints: balance + earn }, { merge: true });
          tx.set(adminDb.collection('pointsTransactions').doc('earn_' + resolvedOrderId), {
            uid: order.buyerId, type: 'earn', points: earn,
            reason: 'order_cashback', orderId: resolvedOrderId, createdAt: new Date(),
          }, { merge: true });
        }
      });
    }

    if (settlement.status !== 'already_paid') {
      await notifyPaidEscrow(resolvedOrderId);
      await postSystemMessage(resolvedOrderId, 'Chat is open. Payment is locked in escrow until Door Code or buyer confirm.');
    }
    return NextResponse.json({
      success: true,
      message: settlement.status === 'points_review'
        ? 'Payment held in escrow. Gas Points redemption needs review.'
        : 'Payment held in escrow',
      orderId: resolvedOrderId,
      pointsSettlement: settlement.status,
    });
  } catch (error) {
    console.error('Verify error:', error);
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 });
  }
}
