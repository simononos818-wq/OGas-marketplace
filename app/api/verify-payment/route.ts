import { NextRequest, NextResponse } from 'next/server';
import type { DocumentReference } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { notifyPaidEscrow } from '../../../lib/escrow';
import { postSystemMessage } from '../../../lib/chat-server';
import { sendSms } from '../../../lib/sms';
import { sendSellerOrderPush } from '../../../lib/push';

async function findPaystackReference(secret: string, orderId?: string, reference?: string) {
  if (reference) return String(reference);
  if (!orderId) return '';

  const orderSnap = await adminDb.collection('orders').doc(orderId).get();
  const stored = orderSnap.data()?.paystackRef as string | undefined;
  if (stored) return stored;

  const res = await fetch('https://api.paystack.co/transaction?perPage=50', {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const data = await res.json();
  const hit = (data.data || []).find(
    (t: any) => t.status === 'success' && t.metadata?.orderId === orderId,
  );
  return hit?.reference || '';
}

async function sendPaidSellerPushOnce(orderRef: DocumentReference, orderId: string, order: any) {
  const claimed = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    const current = snap.data() || {};
    if (current.sellerPushAlertSentAt) return false;
    const priorClaim = current.sellerPushAlertClaimedAt;
    const priorMs = priorClaim?.toMillis?.() ?? (priorClaim ? new Date(priorClaim).getTime() : 0);
    if (priorMs && Date.now() - priorMs < 2 * 60 * 1000) return false;
    tx.update(orderRef, { sellerPushAlertClaimedAt: new Date(), sellerPushAlertStatus: 'sending' });
    return true;
  });
  if (!claimed) return;

  const firstItem = (order.items || [])[0] || {};
  const kg = firstItem.size ?? firstItem.kg ?? order.gasSize ?? 'gas';
  const qty = firstItem.quantity ?? order.quantity ?? 1;
  const amount = Number(order.totalAmount ?? order.total ?? 0);
  const result = await sendSellerOrderPush(
    order.sellerId,
    orderId,
    '🔥 PAYMENT CONFIRMED — NEW OGas ORDER',
    `${qty} × ${kg}kg · ₦${amount.toLocaleString()}. Open Seller Studio to ACCEPT or PASS.`,
  );
  await orderRef.update(result.sent
    ? { sellerPushAlertSentAt: new Date(), sellerPushAlertStatus: 'sent' }
    : { sellerPushAlertStatus: 'failed', sellerPushAlertClaimedAt: null });
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const orderId = (body.orderId as string | undefined)?.trim();
    const bodyRef = (body.reference as string | undefined)?.trim();

    if (!orderId && !bodyRef) {
      return NextResponse.json({ success: false, message: 'Missing orderId or reference' }, { status: 400 });
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json({ success: false, message: 'Paystack not configured' }, { status: 500 });
    }

    let resolvedOrderId = orderId || '';
    if (!resolvedOrderId && bodyRef) {
      const verifyPeek = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(bodyRef)}`,
        { headers: { Authorization: `Bearer ${secretKey}` } },
      );
      const peek = await verifyPeek.json();
      resolvedOrderId = peek.data?.metadata?.orderId || '';
    }

    if (!resolvedOrderId) {
      return NextResponse.json({ success: false, message: 'Could not link this payment to an order' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(resolvedOrderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }
    const order = orderSnap.data()!;

    if (order.buyerId !== user.uid && order.sellerId !== user.uid) {
      return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    }

    if (order.paymentStatus === 'paid' || order.status === 'paid') {
      try {
        await sendPaidSellerPushOnce(orderRef, resolvedOrderId, order);
      } catch (pushError) {
        console.error('Seller push retry for already-paid order failed:', pushError);
      }
      return NextResponse.json({ success: true, message: 'Already marked paid', orderId: resolvedOrderId });
    }

    const reference = await findPaystackReference(secretKey, resolvedOrderId, bodyRef);
    if (!reference) {
      return NextResponse.json({
        success: false,
        message: 'No Paystack reference on this order yet. Confirm the charge in Paystack Transactions.',
      }, { status: 400 });
    }

    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } },
    );
    const data = await res.json();
    if (!data.status || data.data?.status !== 'success') {
      return NextResponse.json({
        success: false,
        message: data.message || 'Paystack has not confirmed this payment',
      }, { status: 400 });
    }

    const metaOrderId = data.data?.metadata?.orderId;
    if (metaOrderId && metaOrderId !== resolvedOrderId) {
      return NextResponse.json({ success: false, message: 'Payment does not match this order' }, { status: 400 });
    }

    // If Gas Points were applied at checkout, the expected amount is the
    // reduced chargedAmount, not the full order total.
    const paidKobo = Number(data.data.amount);
    const expectedNaira = Number(
      order.chargedAmount ?? order.totalAmount ?? order.total ?? order.totalPrice ?? 0,
    );
    const expectedKobo = Math.round(expectedNaira * 100);
    if (expectedKobo > 0 && Math.abs(paidKobo - expectedKobo) > 100) {
      return NextResponse.json({
        success: false,
        message: 'Paid amount does not match order total',
      }, { status: 400 });
    }

    await orderRef.update({
      status: 'paid',
      paymentStatus: 'paid',
      escrowStatus: 'held',
      usedSplitPayment: false,
      paystackRef: reference,
      paystackAmount: paidKobo,
      customerEmail: data.data.customer?.email || null,
      paidAt: new Date(),
      verifiedAt: new Date(),
      verifiedViaApi: true,
      updatedAt: new Date(),
    });

    try {
      await sendPaidSellerPushOnce(orderRef, resolvedOrderId, order);
    } catch (pushError) {
      console.error('Seller push delivery failed after successful payment:', pushError);
    }

    // ── Gas Points deduction (atomic, exactly once) ────────────────────
    const pointsRedeemed = Math.max(0, Math.floor(Number(order.pointsRedeemed) || 0));
    if (pointsRedeemed > 0 && !order.pointsDeducted && order.buyerId) {
      const buyerRef = adminDb.collection('users').doc(order.buyerId);
      const txLogRef = adminDb.collection('pointsTransactions').doc();
      try {
        await adminDb.runTransaction(async (tx) => {
          const [oSnap, uSnap] = await Promise.all([tx.get(orderRef), tx.get(buyerRef)]);
          if (oSnap.data()?.pointsDeducted) return;
          const balance = Math.max(0, Math.floor(Number(uSnap.data()?.gasPoints) || 0));
          const deduct = Math.min(pointsRedeemed, balance);
          tx.set(buyerRef, { gasPoints: balance - deduct }, { merge: true });
          tx.update(orderRef, { pointsDeducted: true, pointsDeductedCount: deduct });
          tx.set(txLogRef, {
            uid: order.buyerId,
            type: 'spend',
            points: deduct,
            reason: 'order_discount',
            orderId: resolvedOrderId,
            createdAt: new Date(),
          });
        });
      } catch (pointsErr) {
        // Payment is already confirmed — never fail the order over points.
        console.error('Points deduction failed (payment still valid):', pointsErr);
      }
    }

    // ── GasBack: every paid order earns GP (2% back, max 500 GP/order) ──
    if (!order.pointsEarned && order.buyerId && expectedNaira > 0) {
      const earnRef = adminDb.collection('users').doc(order.buyerId);
      const earnLogRef = adminDb.collection('pointsTransactions').doc();
      try {
        await adminDb.runTransaction(async (tx) => {
          const oSnap = await tx.get(orderRef);
          if (oSnap.data()?.pointsEarned) return;
          const earn = Math.min(500, Math.floor(expectedNaira * 0.02));
          tx.update(orderRef, { pointsEarned: true, pointsEarnedCount: earn });
          if (earn <= 0) return;
          const uSnap = await tx.get(earnRef);
          const bal = Math.max(0, Math.floor(Number(uSnap.data()?.gasPoints) || 0));
          tx.set(earnRef, { gasPoints: bal + earn }, { merge: true });
          tx.set(earnLogRef, {
            uid: order.buyerId,
            type: 'earn',
            points: earn,
            reason: 'order_cashback',
            orderId: resolvedOrderId,
            createdAt: new Date(),
          });
        });
      } catch (earnErr) {
        // Payment is already confirmed — never fail the order over points.
        console.error('GasBack failed (payment still valid):', earnErr);
      }
    }

    // Best-effort SMS backup for sellers who are not currently online.
    // Payment verification remains successful even if the SMS provider is unavailable.
    if (order.sellerPhone) {
      try {
        const firstItem = (order.items || [])[0] || {};
        const kg = firstItem.size ?? firstItem.kg ?? order.gasSize ?? 'gas';
        const qty = firstItem.quantity ?? order.quantity ?? 1;
        const sms = await sendSms(
          order.sellerPhone,
          `OGas: NEW PAID ORDER #${resolvedOrderId.slice(-6).toUpperCase()}. ${qty} x ${kg}kg. ₦${expectedNaira.toLocaleString()}. Open OGas Seller Studio to ACCEPT or PASS.`,
        );
        if (sms.sent) {
          await orderRef.update({ sellerSmsAlertSentAt: new Date(), sellerSmsAlertStatus: 'sent' });
        } else {
          await orderRef.update({ sellerSmsAlertStatus: 'failed', sellerSmsAlertFailedAt: new Date() });
        }
      } catch (smsError) {
        console.error('Seller order SMS backup failed:', smsError);
        await orderRef.update({ sellerSmsAlertStatus: 'failed', sellerSmsAlertFailedAt: new Date() }).catch(() => {});
      }
    }

    // SMS is the fallback channel when the seller is away from the dashboard.
    // A provider failure must never reverse or fail a payment already verified by Paystack.
    if (order.sellerPhone) {
      try {
        const smsClaimed = await adminDb.runTransaction(async (tx) => {
          const fresh = await tx.get(orderRef);
          const current = fresh.data() || {};
          if (current.sellerSmsAlertSentAt || current.sellerSmsAlertClaimedAt) return false;
          tx.update(orderRef, { sellerSmsAlertClaimedAt: new Date(), sellerSmsAlertStatus: 'sending' });
          return true;
        });
        if (smsClaimed) {
          const firstItem = (order.items || [])[0] || {};
          const kg = firstItem.size ?? firstItem.kg ?? order.gasSize ?? 'gas';
          const qty = firstItem.quantity ?? order.quantity ?? 1;
          const sms = await sendSms(
            order.sellerPhone,
            `OGas: NEW PAID ORDER #${resolvedOrderId.slice(-6).toUpperCase()}. ${qty} x ${kg}kg. ₦${expectedNaira.toLocaleString()}. Open OGas Seller Studio to ACCEPT or PASS.`,
          );
          await orderRef.update(sms.sent
            ? { sellerSmsAlertSentAt: new Date(), sellerSmsAlertStatus: 'sent' }
            : { sellerSmsAlertStatus: 'failed', sellerSmsAlertFailedAt: new Date() });
        }
      } catch (smsError) {
        console.error('Seller order SMS backup failed:', smsError);
        await orderRef.update({ sellerSmsAlertStatus: 'failed', sellerSmsAlertFailedAt: new Date() }).catch(() => {});
      }
    }

    await notifyPaidEscrow(resolvedOrderId);
    await postSystemMessage(
      resolvedOrderId,
      'Chat is open. Payment is locked in escrow until Door Code or buyer confirm.',
    );

    return NextResponse.json({
      success: true,
      message: 'Payment held in escrow',
      orderId: resolvedOrderId,
    });
  } catch (error) {
    console.error('Verify error:', error);
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 });
  }
}
