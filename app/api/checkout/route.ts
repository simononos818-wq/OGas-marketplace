import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { adminDb } from '../../../lib/firebase-admin';
import { OGAS_COMMISSION_PERCENT } from '../../../lib/escrow';
import { requireUser } from '../../../lib/require-user';
import { orderBuyerId, orderTotal } from '../../../lib/fields';
import { reserveGasPointsForCheckout, releaseGasPointsReservation } from '../../../lib/gas-points-settlement';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_CHARGE_NAIRA = 100;

export async function POST(req: NextRequest) {
  let reservationReference = '';
  let reservationOrderId = '';
  let paystackRequestStarted = false;
  try {
    const body = await req.json();
    const { orderId, email, name } = body;
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    if (typeof orderId !== 'string' || !orderId.trim()) {
      return NextResponse.json({ success: false, message: 'Missing orderId' }, { status: 400 });
    }
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) return NextResponse.json({ success: false, message: 'Payment not configured' }, { status: 500 });

    const orderRef = adminDb.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    const order = orderSnap.data()!;
    if (orderBuyerId(order) !== user.uid) return NextResponse.json({ success: false, message: 'Not your order' }, { status: 403 });
    if (
      order.paymentStatus === 'paid' || order.status === 'paid' ||
      order.status === 'cancelled' || order.escrowStatus === 'held' ||
      order.escrowStatus === 'released' || order.paymentMethod === 'cash'
    ) {
      return NextResponse.json({ success: false, message: 'This order is already paid or does not need online payment' }, { status: 409 });
    }

    const totalExpected = orderTotal(order);
    const onlineAmount = Number(order.onlineAmount) || 0;
    const expected = onlineAmount >= MIN_CHARGE_NAIRA && onlineAmount < totalExpected ? onlineAmount : totalExpected;
    if (!Number.isFinite(expected) || expected < MIN_CHARGE_NAIRA) {
      return NextResponse.json({ success: false, message: 'Order total is missing or too small' }, { status: 400 });
    }

    let commissionPercent = Number(order.ogasCommissionPercent ?? NaN);
    if (!Number.isFinite(commissionPercent)) commissionPercent = OGAS_COMMISSION_PERCENT;
    const reference = `OGAS-${orderId}-${Date.now()}-${randomBytes(5).toString('hex')}`;
    reservationReference = reference;
    reservationOrderId = orderId;

    const reservation = await reserveGasPointsForCheckout(adminDb, {
      orderId,
      buyerId: user.uid,
      requestedPoints: Math.max(0, Math.floor(Number(body.pointsToUse) || 0)),
      expectedNaira: expected,
      reference,
      commissionPercent,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    if (!reservation.ok) {
      const status = reservation.reason === 'order_missing' ? 404 :
        reservation.reason === 'not_order_buyer' ? 403 :
        reservation.reason === 'reservation_already_active' ? 409 : 409;
      return NextResponse.json({
        success: false,
        message: reservation.reason === 'reservation_already_active'
          ? 'A payment attempt is already active for this order. Refresh your order before trying again.'
          : 'This order cannot start a new payment. Please refresh and try again.',
      }, { status });
    }

    const charged = reservation.chargedAmount;
    const amountInKobo = Math.round(charged * 100);
    if (amountInKobo < 10000) {
      await releaseGasPointsReservation(adminDb, orderId, reference, 'below_paystack_minimum');
      return NextResponse.json({ success: false, message: 'Amount too small (min ₦100)' }, { status: 400 });
    }

    const commissionInKobo = Math.round(amountInKobo * (commissionPercent / 100));
    const guestEmail = email || (order.buyerPhone
      ? `${String(order.buyerPhone).replace(/\D/g, '')}@guest.ogaslpgmarketplace.com`
      : 'customer@ogaslpgmarketplace.com');

    const payload = {
      email: guestEmail,
      amount: amountInKobo,
      reference,
      metadata: {
        orderId,
        buyerName: name || order.buyerName || '',
        sellerId: order.sellerId || '',
        ogasCommissionPercent: commissionPercent,
        ogasCommissionKobo: commissionInKobo,
        pointsRedeemed: reservation.pointsApplied,
        usedSplitPayment: false,
        escrow: 'held_until_door_code',
      },
      callback_url: `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.ogaslpgmarketplace.com'}/orders?ref=${orderId}&status=paid`,
    };

    paystackRequestStarted = true;
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok || !data.status || !data.data?.authorization_url) {
      await releaseGasPointsReservation(adminDb, orderId, reference, 'paystack_initialization_failed');
      return NextResponse.json({ success: false, message: data.message || 'Could not start payment' }, { status: 400 });
    }

    // Do not overwrite a payment already settled by a fast webhook.
    await adminDb.runTransaction(async (tx) => {
      const latest = await tx.get(orderRef);
      if (!latest.exists || latest.data()?.paystackRef !== reference) return;
      if (latest.data()?.paymentStatus === 'paid' || latest.data()?.status === 'paid') return;
      tx.update(orderRef, { paymentStatus: 'pending', updatedAt: new Date() });
    });

    return NextResponse.json({
      success: true,
      authorization_url: data.data.authorization_url,
      reference,
      split: false,
      pointsApplied: reservation.pointsApplied,
      chargedAmount: charged,
    });
  } catch (error) {
    // A network/timeout error after sending the initialize request is ambiguous:
    // keep the reservation until reconciliation checks this exact reference.
    if (reservationReference && reservationOrderId && !paystackRequestStarted) {
      try { await releaseGasPointsReservation(adminDb, reservationOrderId, reservationReference, 'checkout_failed_before_paystack'); }
      catch (releaseError) { console.error('Checkout reservation release failed:', releaseError); }
    }
    console.error('Checkout error:', error);
    return NextResponse.json({ success: false, message: 'Could not confirm payment initialization. Refresh your order before retrying.' }, { status: 500 });
  }
}
