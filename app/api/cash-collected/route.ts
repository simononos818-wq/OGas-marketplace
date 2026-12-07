import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Seller confirms money physically received. Pure cash pickup may be confirmed
// at the counter before fulfilment; split/COD balances are confirmed at delivery.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId) return NextResponse.json({ success: false, message: 'Missing orderId' }, { status: 400 });

    const ref = adminDb.collection('orders').doc(orderId);
    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error('Order not found'), { status: 404 });
      const order = snap.data()!;
      if (order.sellerId !== user.uid) throw Object.assign(new Error('Not your order'), { status: 403 });

      const isPureCashPickup = order.paymentMethod === 'cash' && order.deliveryType === 'pickup';
      const isCashBalance = Number(order.cashBalance) > 0;
      const isCashOnDelivery = order.paymentMethod === 'cash' && order.deliveryType !== 'pickup';

      if (!isPureCashPickup && !isCashBalance && !isCashOnDelivery) {
        throw Object.assign(new Error('This order has no cash payment to confirm.'), { status: 400 });
      }
      if (isCashBalance && order.status !== 'delivered') {
        throw Object.assign(new Error('Confirm the cash balance after delivery.'), { status: 409 });
      }
      if (isCashOnDelivery && order.status !== 'delivered') {
        throw Object.assign(new Error('Confirm cash after the customer receives the delivery.'), { status: 409 });
      }
      if (order.status === 'completed' || order.cancelledAt || order.disputeStatus === 'open' || order.disputed === true) {
        throw Object.assign(new Error('This order cannot accept a cash confirmation.'), { status: 409 });
      }
      if (order.cashCollected === true) return { already: true };
      tx.update(ref, { cashCollected: true, cashCollectedAt: new Date(), updatedAt: new Date() });
      return { already: false };
    });

    return NextResponse.json({ success: true, already: result.already });
  } catch (error) {
    const e = error as Error & { status?: number };
    if (e.status) return NextResponse.json({ success: false, message: e.message }, { status: e.status });
    console.error('cash-collected failed', error);
    return NextResponse.json({ success: false, message: 'Could not confirm cash collection' }, { status: 500 });
  }
}
