import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

    const rawBody = await req.json().catch(() => ({}));
    const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? rawBody : {};
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const collectionMethod = body.paymentMethod === undefined ? 'cash' : body.paymentMethod;
    if (!orderId) return NextResponse.json({ success: false, message: 'Missing orderId' }, { status: 400 });
    if (collectionMethod !== 'cash' && collectionMethod !== 'transfer') {
      return NextResponse.json({ success: false, message: 'Payment method must be cash or transfer' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const now = new Date();
    const outcome = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { state: 'missing' as const };
      const order = snap.data()!;
      if (order.sellerId !== user.uid) return { state: 'not_seller' as const };
      if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) return { state: 'frozen' as const };
      if (order.status !== 'delivered') return { state: 'not_delivered' as const };

      const isCashOrder = order.paymentMethod === 'cash' || order.escrowStatus === 'cod';
      const amount = isCashOrder
        ? Number(order.totalAmount ?? order.total ?? order.totalPrice ?? 0)
        : Number(order.cashBalance ?? 0);
      if (!Number.isFinite(amount) || amount <= 0) return { state: 'no_cash_balance' as const };
      if (order.cashCollected === true) return { state: 'already' as const, amount: Number(order.cashCollectedAmount || amount) };

      tx.update(orderRef, {
        cashCollected: true,
        cashCollectedAmount: amount,
        cashCollectedBy: user.uid,
        cashCollectedAt: now,
        cashCollectionMethod: collectionMethod,
        cashCollectionHistory: FieldValue.arrayUnion({
          amount, method: collectionMethod, by: user.uid, role: 'seller', at: now,
        }),
        updatedAt: now,
      });
      return { state: 'collected' as const, amount };
    });

    if (outcome.state === 'missing') return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    if (outcome.state === 'not_seller') return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    if (outcome.state === 'frozen') return NextResponse.json({ success: false, message: 'This order is disputed or cancelled' }, { status: 409 });
    if (outcome.state === 'not_delivered') return NextResponse.json({ success: false, message: 'Record delivery and scale weight before confirming collection.' }, { status: 409 });
    if (outcome.state === 'no_cash_balance') return NextResponse.json({ success: false, message: 'There is no outstanding cash balance to collect.' }, { status: 400 });

    return NextResponse.json({ success: true, already: outcome.state === 'already', amountCollected: outcome.amount });
  } catch (error) {
    console.error('Cash collection recording failed:', error);
    return NextResponse.json({ success: false, message: 'Could not record cash collection' }, { status: 500 });
  }
}
