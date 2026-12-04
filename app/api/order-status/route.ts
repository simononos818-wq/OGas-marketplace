import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { postSystemMessage } from '../../../lib/chat-server';
import { sendSms } from '../../../lib/sms';

// Walk-in-first: from 'confirmed' a seller may go straight to 'delivered'
// (weigh & fill at the station) or via 'out_for_delivery' if they deliver.
const SELLER_NEXT: Record<string, string[]> = {
  paid: ['confirmed'],
  pending_cash: ['confirmed'],
  confirmed: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

type SmsJob = { to?: string; message: string; recipient: 'buyer' | 'seller' };

async function sendOrderStatusSms(
  order: Record<string, any>,
  status: string,
  kgDelivered?: number,
) {
  const shortId = String(order.id || '').slice(-6).toUpperCase();
  const kg = Number(kgDelivered || order.kg || order.kilograms || order.quantity || 0);
  const sellerName = typeof order.sellerName === 'string' && order.sellerName.trim()
    ? order.sellerName.trim()
    : 'your seller';

  const jobs: SmsJob[] = [];
  if (status === 'confirmed') {
    jobs.push({
      to: order.buyerPhone,
      recipient: 'buyer',
      message: `OGas order #${shortId}: ${sellerName} has confirmed your order. Your gas is being prepared.`,
    });
  } else if (status === 'out_for_delivery') {
    jobs.push({
      to: order.buyerPhone,
      recipient: 'buyer',
      message: `OGas order #${shortId}: your gas is on the way. Please have your Door Code ready.`,
    });
  } else if (status === 'delivered') {
    jobs.push({
      to: order.buyerPhone,
      recipient: 'buyer',
      message: kg > 0
        ? `OGas order #${shortId}: delivered and weighed at ${kg}kg. Please confirm delivery in the app to release payment.`
        : `OGas order #${shortId}: marked delivered. Please confirm delivery in the app to release payment.`,
    });
    jobs.push({
      to: order.sellerPhone,
      recipient: 'seller',
      message: `OGas order #${shortId}: delivery has been recorded. The buyer has been asked to confirm receipt.`,
    });
  }

  const results = await Promise.allSettled(
    jobs
      .filter((job) => typeof job.to === 'string' && job.to.trim().length > 0)
      .map(async (job) => {
        const result = await sendSms(job.to!, job.message);
        if (!result.sent) {
          console.warn(`Order status SMS not sent (${job.recipient}, ${status}, ${shortId}):`, result.reason);
        }
        return result;
      }),
  );

  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.error(`Order status SMS failed (${status}, ${shortId}):`, result.reason);
    }
  });
}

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
    update.autoCompleteAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  }

  await snap.ref.update(update);

  // SMS is a best-effort side effect: a Termii outage must never undo a status update.
  await sendOrderStatusSms({ ...order, id: orderId }, status, Number(kgDelivered) || undefined);
  await postSystemMessage(orderId, status);
  return NextResponse.json({ success: true });
}
