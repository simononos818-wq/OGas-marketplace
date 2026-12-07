import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { sellerVerified } from '../../../lib/fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

    const parsedBody = await req.json().catch(() => ({}));
    const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody) ? parsedBody : {};
    const kg = Number(body.kg);
    const totalAmount = Math.round(Number(body.totalAmount));
    const buyerPhone = String(body.buyerPhone || '').trim();
    const clientSaleId = String(body.clientSaleId || '').trim();

    if (!Number.isFinite(kg) || kg < 0.05 || kg > 50) {
      return NextResponse.json({ success: false, message: 'Weight must be 0.05kg to 50kg' }, { status: 400 });
    }
    if (!Number.isFinite(totalAmount) || totalAmount < 100) {
      return NextResponse.json({ success: false, message: 'Total must be at least ₦100' }, { status: 400 });
    }
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(clientSaleId)) {
      return NextResponse.json({ success: false, message: 'Sale reference missing. Please retry.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(`walkin_${user.uid}_${clientSaleId}`);
    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const unitPrice = Math.round((totalAmount / kg) * 100) / 100;
    const publicReceiptToken = `wr_${randomBytes(32).toString('base64url')}`;
    const now = new Date();
    let duplicate = false;
    let conflict = false;
    let nextStock = 0;
    let receiptToken = publicReceiptToken;

    await adminDb.runTransaction(async (tx) => {
      const existing = await tx.get(orderRef);
      const sellerSnap = await tx.get(sellerRef);
      if (!sellerSnap.exists) throw Object.assign(new Error('Seller profile not found'), { status: 404 });
      const seller = sellerSnap.data() || {};
      if (seller.isApproved === false || !sellerVerified(seller)) {
        throw Object.assign(new Error('This store cannot record sales yet'), { status: 400 });
      }

      if (existing.exists) {
        const prior = existing.data()!;
        conflict = Number(prior.kgDelivered) !== kg || Number(prior.totalAmount) !== totalAmount || prior.source !== 'walkin';
        duplicate = !conflict;
        receiptToken = String(prior.publicReceiptToken || '');
        nextStock = Number(seller.kgInStock);
        if (!conflict && !receiptToken) throw Object.assign(new Error('Existing sale receipt is incomplete. Contact support before retrying.'), { status: 409 });
        return;
      }

      const currentStock = Number(seller.kgInStock);
      if (!Number.isFinite(currentStock) || currentStock < 0) {
        throw Object.assign(new Error('Your stock balance is not set. Update your inventory before recording a sale.'), { status: 409 });
      }
      if (currentStock + 0.000001 < kg) {
        throw Object.assign(new Error(`Insufficient stock. Available: ${currentStock}kg; required: ${kg}kg.`), { status: 409 });
      }
      nextStock = Math.round((currentStock - kg) * 1000) / 1000;

      tx.create(orderRef, {
        sellerId: user.uid, sellerName: seller.businessName || 'OGas Seller', sellerPhone: seller.phone || '',
        buyerId: null, buyerName: 'Walk-in customer', buyerPhone,
        items: [{ size: String(kg), quantity: 1, unitPrice }], gasSize: String(kg), quantity: 1, pricePerKg: unitPrice,
        deliveryType: 'pickup', deliveryFee: 0, total: totalAmount, totalAmount, totalPrice: totalAmount,
        paymentMethod: 'cash', status: 'completed', paymentStatus: 'cod', escrowStatus: 'cod',
        source: 'walkin', walkin: true, kgDelivered: kg, cashCollected: true, cashCollectedAt: now,
        platformFee: 0, ogasCommission: 0, ogasCommissionPercent: 0, usedSplitPayment: false,
        publicReceiptToken, stockDeductedKg: kg, stockDeductedAt: FieldValue.serverTimestamp(),
        clientSaleId, createdAt: now, updatedAt: now,
      });
      tx.update(sellerRef, { kgInStock: nextStock, inventoryUpdatedAt: FieldValue.serverTimestamp() });
    });

    if (conflict) return NextResponse.json({ success: false, message: 'This sale reference was already used for a different sale.' }, { status: 409 });
    const receiptUrl = `https://ogaslpgmarketplace.com/receipt/walkin/${receiptToken}`;
    return NextResponse.json({
      success: true, orderId: orderRef.id, shortId: orderRef.id.slice(-6).toUpperCase(),
      receiptUrl, duplicate, kgInStock: nextStock,
    });
  } catch (error) {
    const e = error as Error & { status?: number };
    if (e.status) return NextResponse.json({ success: false, message: e.message }, { status: e.status });
    console.error('Walk-in sale recording failed:', error);
    return NextResponse.json({ success: false, message: 'Could not record walk-in sale' }, { status: 500 });
  }
}
