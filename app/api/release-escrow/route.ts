import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { doorCodesMatch } from '../../../lib/door-code';
import { paySellerFromEscrow } from '../../../lib/escrow';
import { postSystemMessage } from '../../../lib/chat-server';
import { SYSTEM_COPY } from '../../../lib/chat';

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const action = body.action;
    const doorCode = body.doorCode;
    if (!orderId) return NextResponse.json({ success: false, message: 'Missing order' }, { status: 400 });

    const orderRef = adminDb.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    const order = orderSnap.data()!;

    if (order.buyerId !== user.uid && order.sellerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    }

    if (order.escrowStatus === 'cod' || order.paymentMethod === 'cash') {
      const cashOutcome = await adminDb.runTransaction(async (tx) => {
        const currentSnap = await tx.get(orderRef);
        if (!currentSnap.exists) return { state: 'missing' as const };
        const current = currentSnap.data()!;
        if (current.buyerId !== user.uid && current.sellerId !== user.uid) return { state: 'not_participant' as const };
        if (current.status === 'completed' && current.escrowStatus === 'cod_done') return { state: 'already' as const };
        if (current.status !== 'delivered') return { state: 'not_delivered' as const };
        if (current.cashCollected !== true) return { state: 'cash_not_collected' as const };
        if (current.disputeStatus === 'open' || current.disputed === true || current.cancelledAt) return { state: 'frozen' as const };

        const completedAt = new Date();
        const completedRole = current.buyerId === user.uid ? 'buyer' : 'seller';
        tx.update(orderRef, {
          status: 'completed',
          statusChangedBy: user.uid,
          statusChangedAt: completedAt,
          statusHistory: FieldValue.arrayUnion({
            status: 'completed', by: user.uid, role: completedRole, at: completedAt,
          }),
          escrowStatus: 'cod_done',
          releasedBy: completedRole,
          releasedAt: completedAt,
          updatedAt: completedAt,
        });
        return { state: 'completed' as const };
      });

      if (cashOutcome.state === 'missing') return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
      if (cashOutcome.state === 'not_participant') return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
      if (cashOutcome.state === 'not_delivered') return NextResponse.json({ success: false, message: 'Order must be delivered before it can be completed' }, { status: 409 });
      if (cashOutcome.state === 'cash_not_collected') return NextResponse.json({ success: false, message: 'Confirm the cash balance has been collected before completing this order.' }, { status: 409 });
      if (cashOutcome.state === 'frozen') return NextResponse.json({ success: false, message: 'This order is disputed or cancelled' }, { status: 409 });

      if (cashOutcome.state === 'completed') {
        try { await postSystemMessage(orderId, SYSTEM_COPY.cash_done); }
        catch (error) { console.error('Cash order completed; system message failed:', error); }
      }
      return NextResponse.json({ success: true, already: cashOutcome.state === 'already', message: 'Cash order completed' });
    }

    if (order.escrowStatus === 'released') {
      return NextResponse.json({ success: true, already: true, message: 'This order has already been released' });
    }
    if (order.escrowStatus === 'releasing') {
      return NextResponse.json({ success: false, message: 'This order has an earlier incomplete release attempt and needs OGas support reconciliation.' }, { status: 409 });
    }
    if (Number(order.cashBalance) > 0 && order.cashCollected !== true) {
      return NextResponse.json({ success: false, message: 'Collect and record the outstanding cash balance before releasing this split-payment order.' }, { status: 409 });
    }
    if (order.paymentStatus !== 'paid') return NextResponse.json({ success: false, message: 'Payment is not in escrow yet' }, { status: 400 });
    if (order.status !== 'delivered') return NextResponse.json({ success: false, message: 'Order must be delivered before escrow can be released' }, { status: 400 });
    if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
      return NextResponse.json({ success: false, message: 'This order is disputed or cancelled' }, { status: 409 });
    }

    if (action === 'seller_code') {
      if (order.sellerId !== user.uid) return NextResponse.json({ success: false, message: 'Only the seller can unlock with the Door Code' }, { status: 403 });
      const secretRef = adminDb.collection('orderSecrets').doc(orderId);
      const secretSnap = await secretRef.get();
      const secret = secretSnap.data() || {};
      const lockedUntil = secret.lockedUntil?.toDate?.() || (secret.lockedUntil ? new Date(secret.lockedUntil) : null);
      if (lockedUntil && lockedUntil.getTime() > Date.now()) {
        const mins = Math.ceil((lockedUntil.getTime() - Date.now()) / 60000);
        return NextResponse.json({ success: false, message: `Too many tries. Ask the buyer again in ${mins} min.` }, { status: 429 });
      }
      if (!order.doorCodeHash || !doorCode || !doorCodesMatch(orderId, order.doorCodeHash, doorCode)) {
        const next = (secret.failedAttempts || 0) + 1;
        const patch: Record<string, unknown> = { failedAttempts: next };
        if (next >= MAX_ATTEMPTS) patch.lockedUntil = new Date(Date.now() + LOCK_MS);
        await secretRef.set(patch, { merge: true });
        return NextResponse.json({
          success: false,
          message: next >= MAX_ATTEMPTS
            ? 'Door Code locked after 5 tries. Ask the buyer and wait 15 minutes.'
            : 'Door Code does not match. Ask the buyer at the door.',
        }, { status: 400 });
      }
      await secretRef.set({ failedAttempts: 0, lockedUntil: null }, { merge: true });
      const result = await paySellerFromEscrow(orderId, 'seller_code', user.uid);
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'seller_force_complete') {
      if (order.sellerId !== user.uid) return NextResponse.json({ success: false, message: 'Only the seller can force-complete' }, { status: 403 });
      const autoCompleteAt = order.autoCompleteAt?.toDate?.() || (order.autoCompleteAt ? new Date(order.autoCompleteAt) : null);
      if (!autoCompleteAt || !Number.isFinite(autoCompleteAt.getTime())) {
        return NextResponse.json({ success: false, message: 'Automatic completion time is missing or invalid. Ask the buyer to confirm with the Door Code.' }, { status: 409 });
      }
      if (autoCompleteAt.getTime() > Date.now()) {
        const mins = Math.ceil((autoCompleteAt.getTime() - Date.now()) / 60000);
        return NextResponse.json({ success: false, message: 'Wait ' + mins + ' min or ask buyer for Door Code' }, { status: 429 });
      }
      const result = await paySellerFromEscrow(orderId, 'seller_force_complete', user.uid);
      return NextResponse.json({ success: true, ...result });
    }

    if (order.buyerId !== user.uid) return NextResponse.json({ success: false, message: 'Only the buyer can confirm receipt' }, { status: 403 });
    const result = await paySellerFromEscrow(orderId, 'buyer', user.uid);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('release-escrow', error);
    return NextResponse.json({ success: false, message: error.message || 'Could not release escrow' }, { status: 500 });
  }
}
