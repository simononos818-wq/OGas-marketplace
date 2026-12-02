import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { postSystemMessage } from '../../../lib/chat-server';

const SELLER_NEXT: Record<string, string[]> = {
  paid: ['confirmed'],
  pending_cash: ['confirmed'],
  confirmed: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

export async function POST(req: NextRequest) {
  const user = await requireUser(req);
  if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
  const status = typeof body?.status === 'string' ? body.status.trim() : '';
  const kgDelivered = body?.kgDelivered;

  if (!orderId || !status) return NextResponse.json({ success: false, message: 'Missing fields' }, { status: 400 });
  if (status === 'completed') {
    return NextResponse.json({ success: false, message: 'Use the Door Code or cash collection confirmation to complete an order.' }, { status: 400 });
  }

  const kg = status === 'delivered' ? Number(kgDelivered) : null;
  if (status === 'delivered' && (!Number.isFinite(kg) || Number(kg) <= 0 || Number(kg) > 100)) {
    return NextResponse.json({ success: false, message: 'Enter a valid scale reading greater than 0kg and no more than 100kg.' }, { status: 400 });
  }

  const orderRef = adminDb.collection('orders').doc(orderId);
  const now = new Date();
  const outcome = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return { state: 'missing' as const };
    const order = snap.data()!;
    if (order.sellerId !== user.uid) return { state: 'not_seller' as const };
    if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) return { state: 'frozen' as const };

    if (order.status === status) {
      if (status !== 'delivered' || Number(order.kgDelivered) === kg) return { state: 'already' as const };
      return { state: 'weight_conflict' as const };
    }

    const allowed = SELLER_NEXT[order.status] || [];
    if (!allowed.includes(status)) return { state: 'invalid_transition' as const };

    const update: Record<string, unknown> = {
      status,
      updatedAt: now,
      statusChangedBy: user.uid,
      statusChangedAt: now,
      statusHistory: FieldValue.arrayUnion({ status, by: user.uid, role: 'seller', at: now }),
    };
    if (status === 'delivered') {
      update.kgDelivered = kg;
      update.weighedAt = now;
      update.deliveredAt = now;
      update.autoCompleteAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    }
    tx.update(orderRef, update);
    return { state: 'updated' as const };
  });

  if (outcome.state === 'missing') return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
  if (outcome.state === 'not_seller') return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
  if (outcome.state === 'frozen') return NextResponse.json({ success: false, message: 'This order is disputed or cancelled and cannot be updated.' }, { status: 409 });
  if (outcome.state === 'weight_conflict') return NextResponse.json({ success: false, message: 'This delivery already has a recorded weight. Contact support for an auditable correction.' }, { status: 409 });
  if (outcome.state === 'invalid_transition') return NextResponse.json({ success: false, message: 'Invalid status change' }, { status: 400 });

  if (outcome.state === 'updated') {
    try { await postSystemMessage(orderId, status); }
    catch (error) { console.error('Order status saved; system message failed:', error); }
  }
  return NextResponse.json({ success: true, already: outcome.state === 'already' });
}
