import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const ADMIN_EMAILS = ['simononos818@gmail.com'];
const STATUSES = new Set(['sourcing_required', 'reviewing', 'quotation_requested', 'quoted', 'completed', 'cancelled']);

async function adminUser(req: NextRequest) {
  const user = await requireUser(req);
  if (!user) return null;
  const profile = await adminDb.collection('users').doc(user.uid).get();
  if (profile.data()?.role === 'admin') return user;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\\s+/i, '');
  if (!token || !ADMIN_EMAILS.includes(user.email || '')) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return decoded.email_verified === true && ADMIN_EMAILS.includes(decoded.email || '') ? user : null;
  } catch {
    return null;
  }
}
function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  try {
    const user = await adminUser(req);
    if (!user) return json({ success: false, message: 'Admins only' }, 403);
    const snap = await adminDb.collection('bulkRequests').orderBy('createdAt', 'desc').limit(100).get();
    const requests = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        buyerId: d.buyerId || '',
        buyerEmail: d.buyerEmail || '',
        quantityTonnes: Number(d.quantityTonnes || 0),
        destination: d.destination || '',
        deliveryDate: d.deliveryDate || null,
        specification: d.specification || '',
        notes: d.notes || '',
        status: d.status || 'sourcing_required',
        internalNote: d.internalNote || '',
        createdAt: d.createdAt?.toDate?.()?.toISOString?.() || null,
      };
    });
    return json({ success: true, requests });
  } catch (error) {
    console.error('admin bulk request list failed', error instanceof Error ? error.message : 'unknown error');
    return json({ success: false, message: 'Could not load bulk requests.' }, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await adminUser(req);
    if (!user) return json({ success: false, message: 'Admins only' }, 403);
    const body = await req.json();
    const requestId = typeof body.requestId === 'string' ? body.requestId : '';
    const status = typeof body.status === 'string' ? body.status : '';
    const internalNote = typeof body.internalNote === 'string' ? body.internalNote.trim().slice(0, 1000) : '';
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(requestId) || !STATUSES.has(status)) {
      return json({ success: false, message: 'Invalid request or status.' }, 400);
    }
    const ref = adminDb.collection('bulkRequests').doc(requestId);
    const snap = await ref.get();
    if (!snap.exists) return json({ success: false, message: 'Bulk request not found.' }, 404);
    await ref.update({ status, internalNote, updatedAt: new Date(), updatedBy: user.uid });
    await adminDb.collection('securityEvents').add({
      eventType: 'bulk_request_admin_update',
      requestId,
      adminUid: user.uid,
      status,
      createdAt: new Date(),
    });
    return json({ success: true, message: 'Bulk request updated.' });
  } catch (error) {
    console.error('admin bulk request update failed', error instanceof Error ? error.message : 'unknown error');
    return json({ success: false, message: 'Could not update bulk request.' }, 500);
  }
}
