import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { sellerVerified } from '../../../lib/fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Sign in required' },
        { status: 401 }
      );
    }

    const parsedBody = await req.json().catch(() => ({}));
    const body =
      parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
        ? parsedBody
        : {};
    const kg = Number(body.kg);
    const totalAmount = Math.round(Number(body.totalAmount));
    const buyerPhone = String(body.buyerPhone || '').trim();

    if (!Number.isFinite(kg) || kg < 0.05 || kg > 50) {
      return NextResponse.json(
        { success: false, message: 'Weight must be 0.05kg to 50kg' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(totalAmount) || totalAmount < 100) {
      return NextResponse.json(
        { success: false, message: 'Total must be at least ₦100' },
        { status: 400 }
      );
    }

    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const sellerSnap = await sellerRef.get();

    if (!sellerSnap.exists) {
      return NextResponse.json(
        { success: false, message: 'Seller profile not found' },
        { status: 404 }
      );
    }

    const seller = sellerSnap.data() || {};
    if (seller.isApproved === false || !sellerVerified(seller)) {
      return NextResponse.json(
        { success: false, message: 'This store cannot record sales yet' },
        { status: 400 }
      );
    }

    const orderRef = adminDb.collection('orders').doc();
    const shortId = orderRef.id.slice(-6).toUpperCase();
    const unitPrice = Math.round((totalAmount / kg) * 100) / 100;
    const publicReceiptToken = `wr_${randomBytes(32).toString('base64url')}`;
    const now = new Date();

    await adminDb.runTransaction(async (tx) => {
      const currentSellerSnap = await tx.get(sellerRef);
      if (!currentSellerSnap.exists) throw new Error('Seller profile not found');
      const currentSeller = currentSellerSnap.data() || {};
      const currentStock = Math.max(0, Number(currentSeller.kgInStock) || 0);
      const nextStock = Math.max(0, currentStock - kg);
      tx.update(sellerRef, {
        kgInStock: nextStock,
        ...(currentStock < kg ? { inventoryShortfallKg: Number(currentSeller.inventoryShortfallKg || 0) + (kg - currentStock) } : {}),
        updatedAt: now,
      });
      tx.set(orderRef, {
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
      paymentMethod: 'cash',
      status: 'completed',
      paymentStatus: 'cod',
      escrowStatus: 'cod',
      source: 'walkin',
      walkin: true,
      kgDelivered: kg,
      cashCollected: true,
      cashCollectedAt: now,
      platformFee: 0,
      ogasCommission: 0,
      ogasCommissionPercent: 0,
      usedSplitPayment: false,
      publicReceiptToken,
      inventoryDeducted: true,
      inventoryDeductedKg: kg,
      inventoryDeductedAt: now,
      inventoryShortfallKg: Math.max(0, kg - currentStock),
      createdAt: now,
      updatedAt: now,
      });
    });

    const receiptUrl = `https://ogaslpgmarketplace.com/receipt/walkin/${publicReceiptToken}`;

    return NextResponse.json({
      success: true,
      orderId: orderRef.id,
      shortId,
      receiptUrl,
    });
  } catch (error) {
    console.error('Walk-in sale recording failed:', error);

    return NextResponse.json(
      { success: false, message: 'Could not record walk-in sale' },
      { status: 500 }
    );
  }
}
