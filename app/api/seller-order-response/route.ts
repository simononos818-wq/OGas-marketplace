import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../../lib/firebase-admin';
import { requireUser } from '../../../../lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '').trim();
    const action = String(body.action || '').trim();
    if (!orderId || !['accept', 'pass'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Choose an order and a valid response.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) return NextResponse.json({ success: false, message: 'Order not found.' }, { status: 404 });

    const order = snap.data()!;
    if (order.sellerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'This order does not belong to your store.' }, { status: 403 });
    }
    if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
      return NextResponse.json({ success: false, message: 'This order is disputed or already cancelled.' }, { status: 409 });
    }

    const actionable = order.status === 'pending_cash' ||
      (order.status === 'paid' && order.paymentStatus === 'paid');
    if (!actionable) {
      return NextResponse.json({ success: false, message: 'This order is not awaiting a seller response.' }, { status: 409 });
    }

    const now = new Date();
    if (action === 'accept') {
      await orderRef.update({
        status: 'confirmed',
        sellerResponse: 'accepted',
        sellerRespondedAt: now,
        updatedAt: now,
        statusChangedBy: user.uid,
        statusChangedAt: now,
        statusHistory: FieldValue.arrayUnion({ status: 'confirmed', by: user.uid, role: 'seller', at: now }),
      });
      return NextResponse.json({ success: true, status: 'confirmed', message: 'Order accepted. The buyer has been notified.' });
    }

    // Passing on an unpaid cash order is safe. A paid order must be refunded
    // through Paystack before it can be cancelled; never strand buyer funds.
    let refundStatus: string | null = null;
    if (order.paymentStatus === 'paid' || order.status === 'paid') {
      const secret = process.env.PAYSTACK_SECRET_KEY;
      if (!secret || !order.paystackRef) {
        return NextResponse.json({ success: false, message: 'This order has been paid. A refund reference is missing, so contact OGas support rather than cancelling it here.' }, { status: 409 });
      }
      const refundRes = await fetch('https://api.paystack.co/refund', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction: order.paystackRef }),
      });
      const refund = await refundRes.json().catch(() => ({}));
      if (!refundRes.ok || !refund.status) {
        console.error('Seller pass refund request failed', { orderId, status: refundRes.status, message: refund.message });
        return NextResponse.json({ success: false, message: 'Paystack could not start the refund. The order remains open; please contact OGas support.' }, { status: 502 });
      }
      refundStatus = String(refund.data?.status || 'pending');
    }

    await orderRef.update({
      status: 'cancelled',
      sellerResponse: 'passed',
      sellerRespondedAt: now,
      cancelledAt: now,
      cancelledBy: 'seller',
      cancellationReason: 'Seller passed on the order',
      paymentStatus: refundStatus ? 'refund_pending' : (order.paymentStatus || 'cod'),
      escrowStatus: refundStatus ? 'refund_pending' : (order.escrowStatus || 'cod'),
      ...(refundStatus ? { paystackRefundStatus: refundStatus, refundRequestedAt: now } : {}),
      updatedAt: now,
      statusChangedBy: user.uid,
      statusChangedAt: now,
      statusHistory: FieldValue.arrayUnion({ status: 'cancelled', by: user.uid, role: 'seller', at: now }),
    });

    return NextResponse.json({
      success: true,
      status: 'cancelled',
      refundStatus,
      message: refundStatus ? 'Order passed on. Paystack refund requested for the buyer.' : 'Order passed on. No payment was collected.',
    });
  } catch (error) {
    console.error('seller-order-response failed:', error);
    return NextResponse.json({ success: false, message: 'Could not update this order. Please try again.' }, { status: 500 });
  }
}
