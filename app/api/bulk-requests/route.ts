import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return response({ success: false, message: 'Sign in to submit a bulk LPG sourcing request.' }, 401);

    const body = await req.json();
    const tonnes = Number(body.tonnes);
    const destination = typeof body.destination === 'string' ? body.destination.trim().slice(0, 240) : '';
    const deliveryDate = typeof body.deliveryDate === 'string' ? body.deliveryDate.trim() : '';
    const specification = typeof body.specification === 'string' ? body.specification.trim().slice(0, 120) : 'Commercial LPG';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';

    if (!Number.isFinite(tonnes) || tonnes < 1 || tonnes > 50) return response({ success: false, message: 'Bulk requests must be between 1 and 50 metric tonnes. Contact OGas for larger requirements.' }, 400);
    if (destination.length < 5) return response({ success: false, message: 'Enter the full gas plant or delivery destination.' }, 400);
    if (specification.length < 3) return response({ success: false, message: 'Please confirm the LPG specification.' }, 400);
    if (!/^[a-f0-9-]{20,80}$/i.test(idempotencyKey)) return response({ success: false, message: 'Invalid request reference. Refresh and try again.' }, 400);
    if (deliveryDate && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(deliveryDate) || Number.isNaN(Date.parse(deliveryDate)))) return response({ success: false, message: 'Enter a valid delivery date.' }, 400);

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 20);
    const requestRef = adminDb.collection('bulkRequests').doc();
    const rateRef = adminDb.collection('rateLimits').doc('bulk_request_' + user.uid);
    const idemRef = adminDb.collection('bulkRequestIdempotency').doc(createHash('sha256').update(user.uid + ':' + idempotencyKey).digest('hex'));
    const outcome = await adminDb.runTransaction(async (tx) => {
      const [rateSnap, idemSnap] = await Promise.all([tx.get(rateRef), tx.get(idemRef)]);
      if (idemSnap.exists) return { duplicate: true, id: String(idemSnap.data()?.requestId || '') };
      const current = rateSnap.data() || {};
      const now = Date.now();
      const windowStart = Number(current.windowStart) || now;
      const count = now - windowStart > 60 * 60 * 1000 ? 0 : Number(current.count) || 0;
      if (count >= 3) return { limited: true };
      tx.create(requestRef, {
        requestType: 'bulk_lpg',
        buyerId: user.uid,
        buyerEmail: user.email || null,
        quantityKg: Math.round(tonnes * 1000),
        quantityTonnes: tonnes,
        destination,
        deliveryDate: deliveryDate || null,
        specification,
        notes,
        source: 'ogas_ai',
        status: 'sourcing_required',
        supplierIds: [],
        selectedSupplierId: null,
        quotedAmount: null,
        currency: 'NGN',
        commissionStatus: 'pending_agreement',
        riskStatus: 'normal',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      tx.set(rateRef, { windowStart: count === 0 ? now : windowStart, count: count + 1, updatedAt: new Date() });
      tx.create(idemRef, { requestId: requestRef.id, uid: user.uid, createdAt: new Date() });
      return { created: true, id: requestRef.id };
    });

    if ('limited' in outcome && outcome.limited) {
      await adminDb.collection('securityEvents').add({
        eventType: 'bulk_request_rate_limited',
        uid: user.uid,
        ipHash,
        route: '/api/bulk-requests',
        createdAt: new Date(),
      });
      return response({ success: false, message: 'For security, bulk sourcing requests are limited to three per account each hour. Please contact OGas support if this is urgent.' }, 429);
    }
    if ('duplicate' in outcome && outcome.duplicate) return response({ success: true, duplicate: true, requestId: outcome.id, message: 'This request was already received. OGas will use the existing request.' });
    return response({ success: true, requestId: outcome.id, status: 'sourcing_required', message: 'Your bulk sourcing request has been recorded. Supplier availability and quotations must still be confirmed by OGas.' }, 201);
  } catch (error) {
    console.error('OGas bulk request failed:', error instanceof Error ? error.message : 'unknown error');
    return response({ success: false, message: 'We could not submit the request. Please try again or contact OGas support.' }, 500);
  }
}
