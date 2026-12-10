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

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '').trim();
    const action = String(body.action || '').trim();
    if (!orderId || !['accept', 'pass'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Choose an order and a valid response.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const now = new Date();
    const claim = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { ok: false as const, status: 404, message: 'Order not found.' };
      const order = snap.data()!;
      if (order.sellerId !== user.uid) return { ok: false as const, status: 403, message: 'This order does not belong to your store.' };
      if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
        return { ok: false as const, status: 409, message: 'This order is disputed or already cancelled.' };
      }

      const paidStatuses = ['paid', 'pending_payment', 'pending'];
      const actionable = order.status === 'pending_cash' ||
        (order.paymentStatus === 'paid' && paidStatuses.includes(order.status));
      const retryableRefund = action === 'pass' && order.paymentStatus === 'paid' &&
        paidStatuses.includes(order.status) && order.sellerResponse === 'refund_failed';
      if (!actionable || (order.sellerResponse && !retryableRefund)) {
        return { ok: false as const, status: 409, message: 'This order has already been answered or is not ready for a seller response.' };
      }

      if (action === 'accept') {
        tx.update(orderRef, {
          status: 'confirmed',
          sellerResponse: 'accepted',
          sellerRespondedAt: now,
          updatedAt: now,
          statusChangedBy: user.uid,
          statusChangedAt: now,
          statusHistory: FieldValue.arrayUnion({ status: 'confirmed', by: user.uid, role: 'seller', at: now }),
        });
        return { ok: true as const, kind: 'accepted' as const };
      }

      const paid = order.paymentStatus === 'paid';
      if (!paid) {
        tx.update(orderRef, {
          status: 'cancelled',
          sellerResponse: 'passed',
          sellerRespondedAt: now,
          cancelledAt: now,
          cancelledBy: 'seller',
          cancellationReason: 'Seller passed on the order',
          updatedAt: now,
          statusChangedBy: user.uid,
          statusChangedAt: now,
          statusHistory: FieldValue.arrayUnion({ status: 'cancelled', by: user.uid, role: 'seller', at: now }),
        });
        return { ok: true as const, kind: 'passed_cash' as const };
      }

      if (!order.paystackRef) {
        return { ok: false as const, status: 409, message: 'This paid order has no Paystack reference. Contact OGas support; the order has not been cancelled.' };
      }
      tx.update(orderRef, {
        sellerResponse: 'refund_processing',
        sellerRespondedAt: now,
        refundRequestedAt: now,
        updatedAt: now,
      });
      return { ok: true as const, kind: 'refund' as const, paystackRef: String(order.paystackRef) };
    });

    if (!claim.ok) {
      return NextResponse.json({ success: false, message: claim.message }, { status: claim.status });
    }
    if (claim.kind === 'accepted') {
      return NextResponse.json({ success: true, status: 'confirmed', message: 'Order accepted. The buyer has been notified.' });
    }
    if (claim.kind === 'passed_cash') {
      return NextResponse.json({ success: true, status: 'cancelled', message: 'Order passed on. No payment was collected.' });
    }

    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      await orderRef.update({ sellerResponse: 'refund_failed', refundError: 'Paystack is not configured', updatedAt: new Date() });
      return NextResponse.json({ success: false, message: 'Paystack is not configured. The paid order remains open; contact OGas support.' }, { status: 503 });
    }

    const refundRes = await fetch('https://api.paystack.co/refund', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ transaction: claim.paystackRef }),
    });
    const refund = await refundRes.json().catch(() => ({}));
    if (!refundRes.ok || !refund.status) {
      console.error('Seller pass refund request failed', { orderId, status: refundRes.status, message: refund.message });
      await orderRef.update({ sellerResponse: 'refund_failed', refundError: String(refund.message || 'Paystack refund request failed').slice(0, 180), updatedAt: new Date() });
      return NextResponse.json({ success: false, message: 'Paystack could not start the refund. The order remains open; you can retry or contact OGas support.' }, { status: 502 });
    }

    const refundStatus = String(refund.data?.status || 'pending');
    await orderRef.update({
      status: 'cancelled',
      sellerResponse: 'passed',
      sellerRespondedAt: new Date(),
      cancelledAt: new Date(),
      cancelledBy: 'seller',
      cancellationReason: 'Seller passed on the order',
      paymentStatus: 'refund_pending',
      escrowStatus: 'refund_pending',
      paystackRefundStatus: refundStatus,
      refundRequestedAt: new Date(),
      updatedAt: new Date(),
      statusChangedBy: user.uid,
      statusChangedAt: new Date(),
      statusHistory: FieldValue.arrayUnion({ status: 'cancelled', by: user.uid, role: 'seller', at: new Date() }),
    });

    return NextResponse.json({
      success: true,
      status: 'cancelled',
      refundStatus,
      message: 'Order passed on. Paystack has accepted the refund request for processing.',
    });
  } catch (error) {
    console.error('seller-order-response failed:', error);
    return NextResponse.json({ success: false, message: 'Could not update this order. Please try again.' }, { status: 500 });
  }
}
