import { NextRequest, NextResponse } from 'next/server';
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
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    const { orderId, action, doorCode } = await req.json();
    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ success: false, message: 'Missing order' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }
    const order = orderSnap.data()!;

    if (order.buyerId !== user.uid && order.sellerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    }

    if (order.escrowStatus === 'cod' || order.paymentMethod === 'cash') {
      if (order.status !== 'delivered') {
        return NextResponse.json({ success: false, message: 'Order must be delivered before it can be completed' }, { status: 400 });
      }
      if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
        return NextResponse.json({ success: false, message: 'This order is disputed or cancelled' }, { status: 409 });
      }
      const completed = await adminDb.runTransaction(async (tx) => {
        const freshOrderSnap = await tx.get(orderRef);
        if (!freshOrderSnap.exists) throw new Error('Order not found');
        const freshOrder = freshOrderSnap.data()!;
        if (freshOrder.sellerId !== order.sellerId || (freshOrder.buyerId !== user.uid && freshOrder.sellerId !== user.uid)) {
          throw new Error('Not your order');
        }
        if (freshOrder.status === 'completed' || freshOrder.escrowStatus === 'cod_done') {
          return { already: true };
        }
        if (freshOrder.status !== 'delivered') {
          throw new Error('Order must be delivered before it can be completed');
        }
        if (freshOrder.disputeStatus === 'open' || freshOrder.disputed === true || freshOrder.cancelledAt) {
          throw new Error('This order is disputed or cancelled');
        }

        const sellerRef = adminDb.collection('sellers').doc(String(freshOrder.sellerId || ''));
        const sellerSnap = await tx.get(sellerRef);
        if (!sellerSnap.exists) throw new Error('Seller inventory record not found');
        if (freshOrder.inventoryDeducted !== true) {
          const item = Array.isArray(freshOrder.items) ? freshOrder.items[0] : undefined;
          const orderedKg = Number(freshOrder.gasSize ?? freshOrder.kg ?? item?.size ?? 0)
            * Math.max(1, Number(freshOrder.quantity ?? item?.quantity ?? 1) || 1);
          const weighedKg = Number(freshOrder.kgDelivered);
          const inventoryKg = Number.isFinite(weighedKg) && weighedKg > 0 ? weighedKg : orderedKg;
          if (!Number.isFinite(inventoryKg) || inventoryKg <= 0) throw new Error('Order has no valid delivered weight');

          const seller = sellerSnap.data() || {};
          const currentStock = Math.max(0, Number(seller.kgInStock) || 0);
          const nextStock = Math.max(0, currentStock - inventoryKg);
          tx.update(sellerRef, {
            kgInStock: nextStock,
            ...(currentStock < inventoryKg ? { inventoryShortfallKg: Number(seller.inventoryShortfallKg || 0) + (inventoryKg - currentStock) } : {}),
            updatedAt: new Date(),
          });
          tx.update(orderRef, {
            inventoryDeducted: true,
            inventoryDeductedKg: inventoryKg,
            inventoryDeductedAt: new Date(),
            inventoryShortfallKg: Math.max(0, inventoryKg - currentStock),
          });
        }

        tx.update(orderRef, {
          status: 'completed',
          escrowStatus: 'cod_done',
          releasedBy: freshOrder.buyerId === user.uid ? 'buyer' : 'seller',
          releasedAt: new Date(),
          updatedAt: new Date(),
        });
        return { already: false };
      });
      if (!completed.already) await postSystemMessage(orderId, SYSTEM_COPY.cash_done);
      return NextResponse.json({ success: true, already: completed.already, message: 'Cash order completed' });
    }

    if (order.escrowStatus === 'released' || order.escrowStatus === 'releasing') {
      return NextResponse.json({ success: true, already: true, message: 'This order has already been released' });
    }
    if (order.paymentStatus !== 'paid') {
      return NextResponse.json({ success: false, message: 'Payment is not in escrow yet' }, { status: 400 });
    }
    if (order.status !== 'delivered') {
      return NextResponse.json({ success: false, message: 'Order must be delivered before escrow can be released' }, { status: 400 });
    }
    if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
      return NextResponse.json({ success: false, message: 'This order is disputed or cancelled' }, { status: 409 });
    }

    if (action === 'seller_code') {
      if (order.sellerId !== user.uid) {
        return NextResponse.json({ success: false, message: 'Only the seller can unlock with the Door Code' }, { status: 403 });
      }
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
      const result = await paySellerFromEscrow(orderId, 'seller_code');
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'seller_force_complete') {
      if (order.sellerId !== user.uid) {
        return NextResponse.json({ success: false, message: 'Only the seller can force-complete' }, { status: 403 });
      }
      const autoCompleteAt = order.autoCompleteAt?.toDate?.() || (order.autoCompleteAt ? new Date(order.autoCompleteAt) : null);
      if (autoCompleteAt && autoCompleteAt.getTime() > Date.now()) {
        const mins = Math.ceil((autoCompleteAt.getTime() - Date.now()) / 60000);
        return NextResponse.json({ success: false, message: 'Wait ' + mins + ' min or ask buyer for Door Code' }, { status: 429 });
      }
      const result = await paySellerFromEscrow(orderId, 'seller_force_complete');
      return NextResponse.json({ success: true, ...result });
    }

    if (order.buyerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'Only the buyer can confirm receipt' }, { status: 403 });
    }
    const result = await paySellerFromEscrow(orderId, 'buyer');
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('release-escrow', error);
    return NextResponse.json({ success: false, message: error.message || 'Could not release escrow' }, { status: 500 });
  }
}
