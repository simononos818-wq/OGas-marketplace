import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { postSystemMessage } from '../../../lib/chat-server';
import { notifyOrderEvent } from '../../../lib/notify';

const SELLER_NEXT: Record<string, string[]> = {
  paid: ['confirmed'],
  pending_cash: ['confirmed'],
  confirmed: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

export async function POST(req: NextRequest) {
  const user = await requireUser(req);
  if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const status = typeof body.status === 'string' ? body.status : '';
  const kg = status === 'delivered' ? Number(body.kgDelivered) : undefined;

  if (!orderId || !status) return NextResponse.json({ success: false, message: 'Missing fields' }, { status: 400 });
  if (status === 'completed') {
    return NextResponse.json({ success: false, message: 'Use the Door Code or cash confirmation to complete an order.' }, { status: 400 });
  }
  if (status === 'delivered' && (!Number.isFinite(kg) || !kg || kg <= 0 || kg > 100)) {
    return NextResponse.json({ success: false, message: 'Enter the kg shown on your scale (e.g. 12.5)' }, { status: 400 });
  }

  const orderRef = adminDb.collection('orders').doc(orderId);
  const now = new Date();
  let orderForNotifications: Record<string, any> | undefined;
  let nextStock: number | undefined;
  let alreadyApplied = false;

  try {
    await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw Object.assign(new Error('Not found'), { status: 404 });
      const order = orderSnap.data()!;
      orderForNotifications = order;

      if (order.sellerId !== user.uid) throw Object.assign(new Error('Not your order'), { status: 403 });
      if (order.disputeStatus === 'open' || order.disputed === true || order.cancelledAt) {
        throw Object.assign(new Error('This order is disputed or cancelled and cannot be updated.'), { status: 409 });
      }

      // A retry after a successful delivery is safe and never deducts stock twice.
      if (status === 'delivered' && order.status === 'delivered' &&
          order.stockDeductedAt && Number(order.stockDeductedKg) === kg &&
          Number(order.kgDelivered) === kg) {
        const sellerSnap = await tx.get(adminDb.collection('sellers').doc(user.uid));
        const currentStock = Number(sellerSnap.data()?.kgInStock);
        nextStock = Number.isFinite(currentStock) ? currentStock : undefined;
        alreadyApplied = true;
        return;
      }

      const allowed = SELLER_NEXT[order.status] || [];
      if (!allowed.includes(status)) throw Object.assign(new Error('Invalid status change'), { status: 400 });

      const update: Record<string, unknown> = {
        status,
        updatedAt: now,
        statusChangedBy: user.uid,
        statusChangedAt: now,
        statusHistory: FieldValue.arrayUnion({ status, by: user.uid, role: 'seller', at: now }),
      };

      if (status === 'delivered') {
        const sellerRef = adminDb.collection('sellers').doc(user.uid);
        const sellerSnap = await tx.get(sellerRef);
        if (!sellerSnap.exists) throw Object.assign(new Error('Seller profile not found'), { status: 404 });
        const currentStock = Number(sellerSnap.data()?.kgInStock);
        if (!Number.isFinite(currentStock) || currentStock < 0) {
          throw Object.assign(new Error('Your stock balance is not set. Update your inventory before completing this order.'), { status: 409 });
        }
        if (currentStock + 0.000001 < kg!) {
          throw Object.assign(new Error(`Insufficient stock. Available: ${currentStock}kg; required: ${kg}kg.`), { status: 409 });
        }
        nextStock = Math.round((currentStock - kg!) * 1000) / 1000;
        update.kgDelivered = kg;
        update.weighedAt = now;
        update.deliveredAt = now;
        update.autoCompleteAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
        update.stockDeductedAt = FieldValue.serverTimestamp();
        update.stockDeductedKg = kg;
        tx.update(sellerRef, { kgInStock: nextStock, inventoryUpdatedAt: FieldValue.serverTimestamp() });
      }

      tx.update(orderRef, update);
    });

    if (alreadyApplied) return NextResponse.json({ success: true, already: true, ...(nextStock !== undefined ? { kgInStock: nextStock } : {}) });
    try {
      await postSystemMessage(orderId, status);
    } catch (error) {
      console.error('order-status system message failed after committed update:', error);
    }

    const notificationEvent =
      status === 'confirmed' ? 'confirmed' :
      status === 'out_for_delivery' ? 'on_the_way' :
      status === 'delivered' ? 'delivered' : null;

    if (notificationEvent && orderForNotifications) {
      const order = orderForNotifications;
      const item = Array.isArray(order.items) ? order.items[0] : undefined;
      const baseKg = Number(order.gasSize ?? order.kg ?? item?.size ?? 0);
      const quantity = Math.max(1, Number(order.quantity ?? item?.quantity ?? 1) || 1);
      void notifyOrderEvent({
        id: orderId,
        buyerPhone: order.buyerPhone || order.customerPhone || order.phone,
        buyerName: order.buyerName || order.customerName,
        sellerPhone: order.sellerPhone,
        sellerName: order.sellerName,
        kg: status === 'delivered' ? kg! : baseKg * quantity,
        total: Number(order.totalAmount ?? order.total ?? order.totalPrice ?? 0),
      }, notificationEvent).catch((error) => console.error('order-status SMS notification failed:', error));
    }

    return NextResponse.json({ success: true, ...(nextStock !== undefined ? { kgInStock: nextStock } : {}) });
  } catch (error) {
    const e = error as Error & { status?: number };
    const statusCode = e.status || 500;
    if (statusCode === 500) console.error('order-status transaction failed:', e);
    return NextResponse.json({ success: false, message: statusCode === 500 ? 'Could not update this order. Please try again.' : e.message }, { status: statusCode });
  }
}
