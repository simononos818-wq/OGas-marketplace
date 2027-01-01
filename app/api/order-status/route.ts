import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { postSystemMessage } from '../../../lib/chat-server';
import { notifyOrderEvent } from '../../../lib/notify';

// Walk-in-first: from 'confirmed' a seller may go straight to 'delivered'
// (weigh & fill at the station) or via 'out_for_delivery' if they deliver.
const SELLER_NEXT: Record<string, string[]> = {
  paid: ['confirmed'],
  pending_cash: ['confirmed'],
  confirmed: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

export async function POST(req: NextRequest) {
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
  }
  const { orderId, status, kgDelivered } = await req.json();
  if (!orderId || !status) {
    return NextResponse.json({ success: false, message: 'Missing fields' }, { status: 400 });
  }
  if (status === 'completed') {
    return NextResponse.json({
      success: false,
      message: 'Use the Door Code to complete a paid order.',
    }, { status: 400 });
  }

  const snap = await adminDb.collection('orders').doc(orderId).get();
  if (!snap.exists) {
    return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
  }
  const order = snap.data()!;
  if (order.sellerId !== user.uid) {
    return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
  }

  // DISPUTE FREEZE: a disputed or cancelled order cannot be advanced by the
  // seller. Escrow release routes enforce the same freeze — this closes the
  // path where a seller walks a disputed order to 'delivered' to unlock it.
  if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
    return NextResponse.json({
      success: false,
      message: 'This order is disputed or cancelled and cannot be updated.',
    }, { status: 409 });
  }

  const allowed = SELLER_NEXT[order.status] || [];
  if (!allowed.includes(status)) {
    return NextResponse.json({ success: false, message: 'Invalid status change' }, { status: 400 });
  }

  const now = new Date();
  // ACTOR AUDIT: every status change records who did it and when. Receipt
  // corrections must be auditable revisions, never silent edits.
  const update: Record<string, unknown> = {
    status,
    updatedAt: now,
    statusChangedBy: user.uid,
    statusChangedAt: now,
    statusHistory: FieldValue.arrayUnion({
      status,
      by: user.uid,
      role: 'seller',
      at: now,
    }),
  };

  // WEIGHED RECEIPT: delivery is only marked after the seller enters the kg on the scale
  if (status === 'delivered') {
    const kg = Number(kgDelivered);
    if (!kg || kg <= 0 || kg > 100) {
      return NextResponse.json({
        success: false,
        message: 'Enter the kg shown on your scale (e.g. 12.5)',
      }, { status: 400 });
    }
    update.kgDelivered = kg;
    update.weighedAt = now;
    update.deliveredAt = now;
    // No seller auto-completion: after 24 hours without buyer confirmation or\n    // Door Code release, this order becomes eligible for manual review.\n    update.escrowReviewDueAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);\n    update.escrowReviewRequired = false;\n    update.escrowReviewStatus = 'waiting_for_buyer_or_door_code';
  }

  await snap.ref.update(update);
  await postSystemMessage(orderId, status);

  // Firebase Functions cannot be redeployed on the current Spark plan.
  // Send lifecycle SMS from this server route after the order write succeeds;
  // never let a Termii failure undo or block the order-status update.
  const notificationEvent =
    status === 'confirmed' ? 'confirmed' :
    status === 'out_for_delivery' ? 'on_the_way' :
    status === 'delivered' ? 'delivered' : null;

  if (notificationEvent) {
    const item = Array.isArray(order.items) ? order.items[0] : undefined;
    const baseKg = Number(order.gasSize ?? order.kg ?? item?.size ?? 0);
    const quantity = Math.max(1, Number(order.quantity ?? item?.quantity ?? 1) || 1);
    const deliveredKg = Number(kgDelivered);
    void notifyOrderEvent({
      id: orderId,
      buyerPhone: order.buyerPhone || order.customerPhone || order.phone,
      buyerName: order.buyerName || order.customerName,
      sellerPhone: order.sellerPhone,
      sellerName: order.sellerName,
      kg: status === 'delivered' ? deliveredKg : baseKg * quantity,
      total: Number(order.totalAmount ?? order.total ?? order.totalPrice ?? 0),
    }, notificationEvent).catch((error) => {
      console.error('order-status SMS notification failed:', error);
    });
  }

  return NextResponse.json({ success: true });
}
