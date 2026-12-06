import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { sellerVerified } from '../../../lib/fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const pricePerKg = Number(body.pricePerKg);
    const stockAdjustmentKg = Number(body.stockAdjustmentKg);
    if (!Number.isFinite(pricePerKg) || pricePerKg <= 0 || !Number.isFinite(stockAdjustmentKg)) {
      return NextResponse.json({ success: false, message: 'Enter a valid price and stock adjustment' }, { status: 400 });
    }

    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const updatedStock = await adminDb.runTransaction(async (tx) => {
      const sellerSnap = await tx.get(sellerRef);
      if (!sellerSnap.exists) throw new Error('Seller profile not found');
      const seller = sellerSnap.data() || {};
      if (seller.isApproved === false || !sellerVerified(seller)) throw new Error('This store cannot update inventory yet');

      const currentStock = Math.max(0, Number(seller.kgInStock) || 0);
      const nextStock = currentStock + stockAdjustmentKg;
      if (nextStock < 0) throw new Error('Stock adjustment cannot reduce inventory below 0 kg');
      if (nextStock > 100000) throw new Error('Stock value is too high');

      tx.update(sellerRef, {
        pricePerKg,
        kgInStock: Math.round(nextStock * 1000) / 1000,
        updatedAt: new Date(),
      });
      return Math.round(nextStock * 1000) / 1000;
    });

    return NextResponse.json({ success: true, kgInStock: updatedStock });
  } catch (error: any) {
    const message = error?.message || 'Could not save inventory';
    const status = /not found/i.test(message) ? 404 : /cannot|valid|high|update inventory/i.test(message) ? 400 : 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
