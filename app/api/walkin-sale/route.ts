import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { sellerVerified } from '../../../lib/fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PaymentType = 'cash' | 'transfer';

function normalizeNgPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^0[7-9]0\d{8}$/.test(digits)) return '234' + digits.slice(1);
  if (/^234[7-9]0\d{8}$/.test(digits)) return digits;
  return null;
}

function lagosDay(date: Date): string {
  return new Date(date.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, ok: false, message: 'Sign in required' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const kg = Number(body?.kg);
    const totalAmount = Math.round(Number(body?.totalAmount ?? body?.amount));
    const buyerPhone = String(body?.buyerPhone ?? body?.customerPhone ?? '').trim().slice(0, 32);
    const paymentType: PaymentType = body?.paymentType === 'transfer' ? 'transfer' : 'cash';
    const confirmPaymentReceived = body?.confirmPaymentReceived === true;
    if (paymentType === 'transfer' && !confirmPaymentReceived) {
      return NextResponse.json({ success: false, ok: false, message: 'Confirm the transfer has entered your shop account before recording the sale.' }, { status: 400 });
    }
    const clientSaleId = String(body?.clientSaleId || randomBytes(16).toString('hex')).trim();

    if (body?.shopId && body.shopId !== user.uid) {
      return NextResponse.json({ success: false, ok: false, message: 'You can only complete sales for your own shop.' }, { status: 403 });
    }
    if (!Number.isFinite(kg) || kg < 0.05 || kg > 100) {
      return NextResponse.json({ success: false, ok: false, message: 'Weight must be between 0.05 kg and 100 kg' }, { status: 400 });
    }
    if (!Number.isFinite(totalAmount) || totalAmount < 100 || totalAmount > 10_000_000) {
      return NextResponse.json({ success: false, ok: false, message: 'Enter a valid amount of at least ₦100' }, { status: 400 });
    }
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(clientSaleId)) {
      return NextResponse.json({ success: false, ok: false, message: 'Invalid sale reference. Please try again.' }, { status: 400 });
    }

    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const orderRef = adminDb.collection('orders').doc(`walkin_${user.uid}_${clientSaleId}`);
    const walkinRef = adminDb.collection('walkins').doc(`${user.uid}_${clientSaleId}`);
    const now = new Date();
    const day = lagosDay(now);
    const receiptToken = `wr_${randomBytes(32).toString('base64url')}`;
    const unitPrice = Math.round((totalAmount / kg) * 100) / 100;

    const result = await adminDb.runTransaction(async (tx) => {
      const [sellerSnap, orderSnap, walkinSnap] = await Promise.all([
        tx.get(sellerRef),
        tx.get(orderRef),
        tx.get(walkinRef),
      ]);
      if (!sellerSnap.exists) throw new Error('Seller profile not found');
      const seller = sellerSnap.data() || {};

      if (orderSnap.exists || walkinSnap.exists) {
        if (!orderSnap.exists || !walkinSnap.exists) throw new Error('This sale is being reconciled. Please contact support before retrying.');
        const existing = orderSnap.data()!;
        const sameSale = Number(existing.kgDelivered) === kg
          && Number(existing.totalAmount) === totalAmount
          && (existing.paymentMethod === paymentType || existing.paymentMethod === (paymentType === 'cash' ? 'cash' : 'transfer'));
        if (!sameSale) throw new Error('This sale reference was already used for different sale details.');
        return {
          duplicate: true,
          receiptToken: String(existing.publicReceiptToken || ''),
          shortId: orderRef.id.slice(-6).toUpperCase(),
          kgInStock: Math.max(0, Number(seller.kgInStock ?? seller.stockKg ?? 0) || 0),
        };
      }

      if (seller.isApproved === false || !sellerVerified(seller)) {
        throw new Error('Seller account is not approved or verified for walk-in sales.');
      }
      const currentStock = Math.max(0, Number(seller.kgInStock ?? seller.stockKg ?? 0) || 0);
      if (currentStock + 0.000001 < kg) {
        throw new Error(`Insufficient stock: only ${currentStock.toFixed(2)} kg available`);
      }
      const nextStock = Math.round((currentStock - kg) * 1000) / 1000;
      const shortId = orderRef.id.slice(-6).toUpperCase();
      const common = {
        sellerId: user.uid,
        shopId: user.uid,
        sellerName: seller.businessName || 'OGas Seller',
        kg,
        amountNaira: totalAmount,
        paymentType,
        customerPhone: buyerPhone || null,
        source: 'seller-studio',
        status: 'completed',
        paymentStatus: 'paid_offline',
        settlementStatus: 'received_by_seller',
        settlementMethod: 'direct',
        sellerEarnings: totalAmount,
        commission: 0,
        day,
        clientSaleId,
        orderId: orderRef.id,
        createdAt: FieldValue.serverTimestamp(),
        paidAt: FieldValue.serverTimestamp(),
        completedAt: FieldValue.serverTimestamp(),
      };

      tx.update(sellerRef, { kgInStock: nextStock, inventoryUpdatedAt: now, updatedAt: now });
      tx.create(orderRef, {
        sellerId: user.uid,
        sellerName: seller.businessName || 'OGas Seller',
        sellerPhone: seller.phone || '',
        buyerId: null,
        buyerName: 'Walk-in customer',
        buyerPhone,
        items: [{ size: String(kg), quantity: 1, unitPrice }],
        gasSize: String(kg),
        quantity: 1,
        pricePerKg: unitPrice,
        deliveryType: 'pickup',
        deliveryFee: 0,
        total: totalAmount,
        totalAmount,
        totalPrice: totalAmount,
        paymentMethod: paymentType,
        paymentStatus: 'paid_offline',
        escrowStatus: paymentType === 'cash' ? 'cod' : 'walkin_paid',
        status: 'completed',
        source: 'walkin',
        walkin: true,
        kgDelivered: kg,
        cashCollected: paymentType === 'cash',
        cashCollectedAt: paymentType === 'cash' ? now : null,
        transferConfirmed: paymentType === 'transfer' && confirmPaymentReceived,
        platformFee: 0,
        ogasCommission: 0,
        ogasCommissionPercent: 0,
        usedSplitPayment: false,
        publicReceiptToken: receiptToken,
        inventoryDeducted: true,
        inventoryDeductedKg: kg,
        inventoryDeductedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      tx.create(walkinRef, common);
      return { duplicate: false, receiptToken, shortId, kgInStock: nextStock };
    });

    let walkinsToday = 0;
    try {
      const countSnap = await adminDb.collection('walkins')
        .where('shopId', '==', user.uid)
        .where('day', '==', day)
        .count()
        .get();
      walkinsToday = countSnap.data().count;
    } catch {
      // The sale is already safely recorded; count display is non-critical.
    }

    const normalized = buyerPhone ? normalizeNgPhone(buyerPhone) : null;
    if (!result.duplicate && normalized) {
      const sellerSnap = await sellerRef.get();
      const shopName = String(sellerSnap.data()?.businessName || 'your gas seller');
      const message = `Thanks for refilling at ${shopName} (${kg}kg - N${totalAmount.toLocaleString('en-NG')}). Next refill on OGas gets you N200 off. Live price: https://www.ogaslpgmarketplace.com/buy`;
      const apiKey = process.env.TERMII_API_KEY;
      const senderId = process.env.TERMII_SENDER_ID;
      if (apiKey && senderId) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          await fetch(`${process.env.TERMII_BASE_URL || 'https://api.ng.termii.com'}/api/sms/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({ api_key: apiKey, to: normalized, from: senderId, sms: message, type: 'plain', channel: 'dnd' }),
          });
        } catch {
          // SMS is best-effort and must not affect a completed sale.
        } finally {
          clearTimeout(timeout);
        }
      }
    }

    const receiptUrl = `https://ogaslpgmarketplace.com/receipt/walkin/${result.receiptToken}`;
    return NextResponse.json({
      success: true,
      ok: true,
      orderId: `walkin_${user.uid}_${clientSaleId}`,
      saleId: `${user.uid}_${clientSaleId}`,
      shortId: result.shortId,
      receiptUrl,
      walkinsToday,
      amountReceived: totalAmount,
      paymentType,
      paymentStatus: 'paid_offline',
      settlementStatus: 'received_by_seller',
      duplicate: result.duplicate,
      kgInStock: result.kgInStock,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not record walk-in sale';
    const status = /insufficient stock/i.test(message) ? 409
      : /not approved or verified/i.test(message) ? 403
      : /seller profile not found/i.test(message) ? 404
      : /different sale details|being reconciled/i.test(message) ? 409
      : 500;
    console.error('Walk-in sale recording failed:', message);
    return NextResponse.json({ success: false, ok: false, message, error: message }, { status });
  }
}
