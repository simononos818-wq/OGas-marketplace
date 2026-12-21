import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { getMessaging } from 'firebase-admin/messaging';
import { requireUser } from '../../../lib/require-user';
import { hashDoorCode, makeDoorCode, formatDoorCode } from '../../../lib/door-code';
import { sendSms } from '../../../lib/sms';
import { openOrderChat } from '../../../lib/chat-server';
import { sellerVerified } from '../../../lib/fields';
import { isNgPhone, normalizeNgPhone } from '../../../lib/phone';
import { OGAS_COMMISSION_PERCENT, estimatePaystackFeeNaira } from '../../../lib/escrow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      sellerId,
      kg,
      deliveryType,
      paymentMethod,
      buyerPhone,
      buyerName,
      buyerAddress,
      quantity,
    } = body;

    const phone = normalizeNgPhone(String(buyerPhone || '').trim());
    if (!sellerId || !isNgPhone(phone)) {
      return NextResponse.json({ success: false, message: 'Phone number is required' }, { status: 400 });
    }

    const rlRef = adminDb.collection('rateLimits').doc('order_' + user.uid);
    const allowed = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(rlRef);
      const d: any = snap.data() || {};
      const now = Date.now();
      let start = Number(d.start) || 0;
      let count = Number(d.count) || 0;
      if (now - start > 60 * 60 * 1000) {
        start = now;
        count = 0;
      }
      if (count >= 8) return false;
      tx.set(rlRef, { start, count: count + 1 });
      return true;
    });
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Too many orders. Please wait a while and try again.' },
        { status: 429 },
      );
    }

    const sellerSnap = await adminDb.collection('sellers').doc(sellerId).get();
    if (!sellerSnap.exists) {
      return NextResponse.json({ success: false, message: 'Seller not found' }, { status: 404 });
    }
    const seller = sellerSnap.data()!;
    if (seller.isApproved === false || !sellerVerified(seller)) {
      return NextResponse.json({ success: false, message: 'This store cannot take orders yet' }, { status: 400 });
    }

    const size = Number(kg);
    if (!Number.isFinite(size) || size < 0.05 || size > 50) {
      return NextResponse.json({ success: false, message: 'Gas size must be at least 0.05kg' }, { status: 400 });
    }
    const qty = Math.min(20, Math.max(1, Math.floor(Number(quantity) || 1)));
    const original = Number(seller.pricePerKg);
    if (!Number.isFinite(original) || original <= 0) {
      return NextResponse.json({ success: false, message: 'Seller has not set a price' }, { status: 400 });
    }
    const discounted = original;
    const configuredFee = seller.deliveryFee == null ? 500 : Number(seller.deliveryFee);
    if (!Number.isFinite(configuredFee) || configuredFee < 0) {
      return NextResponse.json({ success: false, message: 'Seller delivery fee is invalid' }, { status: 400 });
    }
    const deliveryFee = deliveryType === 'pickup' ? 0 : configuredFee;
    const gasCost = discounted * size * qty;
    const totalAmount = gasCost + deliveryFee;
    // Partial payment: buyer pays part online now, balance as cash on delivery.
    const requestedOnline = paymentMethod === 'cash' ? 0 : Math.floor(Number((body as any)?.onlineAmount) || 0);
    const onlineAmount = requestedOnline >= 100 && requestedOnline < totalAmount ? requestedOnline : totalAmount;
    const cashBalance = paymentMethod === 'cash' ? totalAmount : Math.max(totalAmount - onlineAmount, 0);
    const isSplit = paymentMethod !== 'cash' && cashBalance > 0;
    const method = paymentMethod === 'cash' ? 'cash' : 'paystack';
    const isCash = method === 'cash';
    // THE ONE NUMBER (ruling 2026-11-23): 5% on card orders, locked here at
    // creation, never recomputed later. Cash orders: 0%, forever.
    const commissionPct = isCash ? 0 : OGAS_COMMISSION_PERCENT;
    const platformFee = Math.round(onlineAmount * (commissionPct / 100));
    // OGas absorbs the Paystack card fee out of its commission — recorded as an
    // estimate for accounting, never charged to buyer or seller.
    const paystackFeeEstimate = isCash ? 0 : estimatePaystackFeeNaira(onlineAmount);

    const userRef = adminDb.collection('users').doc(user.uid);
    await userRef.set(
      {
        phone,
        name: buyerName || '',
        lastAddress: buyerAddress || '',
        updatedAt: new Date(),
      },
      { merge: true },
    );

    const orderRef = adminDb.collection('orders').doc();
    const orderId = orderRef.id;
    const doorCode = isCash ? null : makeDoorCode();
    const doorCodeHash = doorCode ? hashDoorCode(orderId, doorCode) : null;

    await orderRef.set({
      buyerId: user.uid,
      userId: user.uid,
      buyerName: buyerName || '',
      buyerPhone: phone,
      buyerEmail: user.email || '',
      buyerAddress: buyerAddress || '',
      sellerId,
      sellerName: seller.businessName || 'Unknown Seller',
      sellerPhone: seller.phone || '',
      items: [{ size: String(size), quantity: qty, unitPrice: discounted }],
      gasSize: String(size),
      quantity: qty,
      pricePerKg: discounted,
      deliveryType: deliveryType === 'pickup' ? 'pickup' : 'delivery',
      deliveryFee,
      total: totalAmount,
      totalAmount,
      totalPrice: totalAmount,
      paymentMethod: isSplit ? 'split' : method,
      ...(isSplit ? { onlineAmount, cashBalance, cashCollected: false } : {}),
      status: isCash ? 'pending_cash' : 'pending_payment',
      paymentStatus: isCash ? 'cod' : 'pending',
      escrowStatus: isCash ? 'cod' : 'pending',
      doorCodeHash,
      ogasCommissionPercent: commissionPct,
      platformFee,
      ogasCommission: platformFee,
      paystackFeeEstimate,
      usedSplitPayment: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (doorCode) {
      await adminDb.collection('orderSecrets').doc(orderId).set({
        buyerId: user.uid,
        doorCode,
        createdAt: new Date(),
      });
    }

    await openOrderChat({
      id: orderId,
      buyerId: user.uid,
      sellerId,
      buyerName: buyerName || '',
      sellerName: seller.businessName || 'Unknown Seller',
      buyerPhone: phone,
      sellerPhone: seller.phone || '',
      gasSize: String(size),
      quantity: qty,
    });

    if (isCash) {
      await sendSms(
        phone,
        `OGas: cash order #${orderId.slice(-6).toUpperCase()} placed. Pay when you collect your gas.`,
      );
      if (seller.phone) {
        await sendSms(
          seller.phone,
          `OGas: cash order #${orderId.slice(-6).toUpperCase()} from ${phone}. ${size}kg.`,
        );
      }
    }

    return NextResponse.json({
      success: true,
      orderId,
      totalAmount,
      doorCode: doorCode ? formatDoorCode(doorCode) : null,
    });
  } catch (error) {
    console.error('create-order', error);
    return NextResponse.json({ success: false, message: 'Could not place order' }, { status: 500 });
  }
}
