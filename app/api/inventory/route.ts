import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';
import { sellerVerified } from '../../../lib/fields';
import { isValidPricePerKg } from '../../../lib/pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const pricePerKg = Number(body.pricePerKg);
    const expectedStock = Number(body.expectedStock);
    const requestedStock = Number(body.kgInStock);
    if (!isValidPricePerKg(pricePerKg)) {
      return NextResponse.json({ success: false, message: 'Enter a valid price per kg.' }, { status: 400 });
    }
    if (!Number.isFinite(expectedStock) || expectedStock < 0 ||
        !Number.isFinite(requestedStock) || requestedStock < 0 || requestedStock > 100000) {
      return NextResponse.json({ success: false, message: 'Enter a valid stock quantity.' }, { status: 400 });
    }
    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(sellerRef);
      if (!snap.exists) throw Object.assign(new Error('Seller profile not found.'), { status: 404 });
      const seller = snap.data() || {};
      if (seller.isApproved === false || !sellerVerified(seller)) {
        throw Object.assign(new Error('Your seller account is not approved to update marketplace inventory.'), { status: 403 });
      }
      const current = seller.kgInStock === undefined || seller.kgInStock === null ? 0 : Number(seller.kgInStock);
      if (!Number.isFinite(current) || current < 0) {
        throw Object.assign(new Error('Your current stock balance is not available. Refresh your store and try again.'), { status: 409 });
      }
      if (Math.abs(current - expectedStock) > 0.000001) {
        throw Object.assign(new Error('Stock changed while you were editing. Your latest balance has been refreshed; review it and save again.'), { status: 409, currentStock: current });
      }
      const next = Math.round(requestedStock * 1000) / 1000;
      tx.update(sellerRef, {
        pricePerKg,
        kgInStock: next,
        inventoryUpdatedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { kgInStock: next, pricePerKg };
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const e = error as Error & { status?: number; currentStock?: number };
    if (e.status) return NextResponse.json({ success: false, message: e.message, ...(e.currentStock !== undefined ? { kgInStock: e.currentStock } : {}) }, { status: e.status });
    console.error('inventory update failed', error);
    return NextResponse.json({ success: false, message: 'Could not update inventory. Please try again.' }, { status: 500 });
  }
}
