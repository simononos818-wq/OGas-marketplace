import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { adminDb } from '../../../lib/firebase-admin';
import { notifyPaidEscrow } from '../../../lib/escrow';
import { postSystemMessage } from '../../../lib/chat-server';
import { notifyOrderEvent } from '../../../lib/notify';
import { settleVerifiedPayment } from '../../../lib/gas-points-settlement';

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
    }

    const rawBody = await req.text();
    const signature = req.headers.get('x-paystack-signature');
    if (!signature) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
    const hash = createHmac('sha512', secret).update(rawBody).digest('hex');
    const sigA = Buffer.from(hash, 'hex');
    const sigB = Buffer.from(signature, 'hex');
    if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) {
      console.error('webhook bad signature');
      return NextResponse.json({ ok: false }, { status: 401 });
    }

    const event = JSON.parse(rawBody);
    if (event.event !== 'charge.success') {
      return NextResponse.json({ received: true });
    }

    const data = event.data;
    const reference = data.reference;
    const orderId = data.metadata?.orderId;
    if (!reference) {
      return NextResponse.json({ received: true });
    }

    const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const verified = await verifyRes.json();
    if (!verified.status || verified.data?.status !== 'success') {
      return NextResponse.json({ received: true, skipped: 'not_success' });
    }

    const verifiedOrderId = String(verified.data?.metadata?.orderId || '');
    if (!verifiedOrderId || (orderId && orderId !== verifiedOrderId) ||
        verified.data?.reference !== reference) {
      return NextResponse.json({ received: true, skipped: 'reference_or_metadata_mismatch' });
    }
    const resolvedOrderId = verifiedOrderId;
    const orderRef = adminDb.collection('orders').doc(resolvedOrderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return NextResponse.json({ received: true, skipped: 'missing_order' });
    const order = orderSnap.data()!;
    if (order.paystackRef !== reference) {
      return NextResponse.json({ received: true, skipped: 'stored_reference_mismatch' });
    }

    const paidKobo = Number(verified.data.amount);
    const expectedNaira = Number(order.chargedAmount ?? order.totalAmount ?? order.total ?? order.totalPrice ?? 0);
    const expectedKobo = Math.round(expectedNaira * 100);
    const settlement = await settleVerifiedPayment(adminDb, {
      orderId: resolvedOrderId,
      reference,
      paidKobo,
      expectedKobo,
      via: 'webhook',
      customerEmail: verified.data.customer?.email || null,
    });
    if (settlement.status === 'reference_mismatch' || settlement.status === 'amount_mismatch') {
      console.error('webhook payment mismatch', { orderId: resolvedOrderId, reference, paidKobo, expectedKobo });
      try {
        await adminDb.collection('webhookAlerts').doc('mismatch_' + resolvedOrderId).set({
          type: settlement.status,
          orderId: resolvedOrderId,
          reference,
          paidKobo,
          expectedKobo,
          createdAt: new Date(),
        }, { merge: true });
      } catch (alertErr) { console.error('webhook alert write failed:', alertErr); }
      return NextResponse.json({ received: true, skipped: settlement.status });
    }
    if (settlement.status === 'missing_order') {
      return NextResponse.json({ received: true, skipped: 'missing_order' });
    }
    if (settlement.status === 'already_paid') {
      return NextResponse.json({ received: true, message: 'Already processed' });
    }

    // GasBack is independently idempotent. Redemption was consumed atomically
    // with the paid status by settleVerifiedPayment.
    if (!order.pointsEarned && order.buyerId && expectedNaira > 0) {
      const buyerRef = adminDb.collection('users').doc(order.buyerId);
      await adminDb.runTransaction(async (tx) => {
        const currentOrder = await tx.get(orderRef);
        if (currentOrder.data()?.pointsEarned) return;
        const earn = Math.min(500, Math.floor(expectedNaira * 0.02));
        const buyer = await tx.get(buyerRef);
        const balance = Math.max(0, Math.floor(Number(buyer.data()?.gasPoints) || 0));
        tx.update(orderRef, { pointsEarned: true, pointsEarnedCount: earn });
        if (earn > 0) {
          tx.set(buyerRef, { gasPoints: balance + earn }, { merge: true });
          tx.set(adminDb.collection('pointsTransactions').doc('earn_' + resolvedOrderId), {
            uid: order.buyerId, type: 'earn', points: earn,
            reason: 'order_cashback', orderId: resolvedOrderId, createdAt: new Date(),
          }, { merge: true });
        }
      });
    }

    await notifyPaidEscrow(resolvedOrderId);
    await postSystemMessage(resolvedOrderId, 'Chat is open. Payment is locked in escrow until Door Code or buyer confirm.');

    // SMS buyer + seller via Termii (payment confirmed = order placed)
    try {
      const sellerId = order.sellerId || order.vendorId || order.shopId;
      let sellerPhone: string | undefined;
      let sellerName: string | undefined = order.sellerName || order.vendorName || order.shopName;
      if (sellerId) {
        const vSnap = await adminDb.collection('vendors').doc(String(sellerId)).get();
        if (vSnap.exists) {
          const vd: any = vSnap.data()!;
          sellerPhone = vd.phone || vd.phoneNumber || vd.whatsapp;
          sellerName = sellerName || vd.businessName || vd.name;
        }
      }
      const buyerPhone = order.buyerPhone || order.customerPhone || order.phone;
      const kg = Number(order.kg || order.kilograms || 0);
      const total = Number(order.total || order.totalAmount || (paidKobo ? paidKobo / 100 : 0) || 0);
      await notifyOrderEvent(
        { id: resolvedOrderId, buyerPhone, sellerPhone, sellerName, kg, total },
        'placed'
      );
    } catch (smsErr) {
      console.error('placed SMS failed:', smsErr);
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json({ error: 'processing_failed' }, { status: 500 });
  }
}
