import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash } from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
const normalize = (s: string) => s.trim().toUpperCase().replace(/[\s-]/g, '');
const key = (s: string) => createHash('sha256').update(s).digest('hex');
async function identity(req: NextRequest) {
  const h = req.headers.get('authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  try { return await adminAuth.verifyIdToken(h.slice(7), true); } catch { return null; }
}
function admin(u: { admin?: unknown; email?: string; email_verified?: boolean }) {
  return u.admin === true || (u.email_verified === true && u.email === 'simononos818@gmail.com');
}
async function seller(uid: string) {
  const s = await adminDb.collection('sellers').doc(uid).get();
  const d = s.data();
  return !!d && (d.isApproved === true || d.isVerified === true || d.verified === true) &&
    d.status !== 'rejected' && d.sellerStatus !== 'rejected';
}
// A match is a recorded check, not a GPS location or an accusation.
async function recordMatch(id: string, checker: string) {
  const cr = adminDb.collection('cylinderPassports').doc(id);
  await adminDb.runTransaction(async tx => {
    const c = await tx.get(cr), d = c.data();
    if (!d || d.theftStatus !== 'reported_stolen' || !d.ownerId || d.ownerId === checker) return;
    const day = new Date().toISOString().slice(0, 10);
    const eventId = key(id + ':' + checker + ':' + day);
    const event = adminDb.collection('cylinderMatchEvents').doc(eventId);
    if ((await tx.get(event)).exists) return;
    tx.create(event, { cylinderId: id, checkedBy: checker, ownerId: d.ownerId, createdAt: FieldValue.serverTimestamp() });
    tx.create(adminDb.collection('notifications').doc('cyl_' + eventId), {
      userId: d.ownerId, type: 'cylinder_match', cylinderId: id,
      message: 'A reported cylinder was checked by another seller. Contact OGas support for review.',
      createdAt: FieldValue.serverTimestamp(), readAt: null
    });
  });
}
export async function GET(req: NextRequest) {
  const u = await identity(req);
  if (!u) return fail('Sign in required', 401);
  try {
    if (req.nextUrl.searchParams.get('review') === '1') {
      if (!admin(u)) return fail('Admin only', 403);
      const q = await adminDb.collection('cylinderTheftReports').where('status', '==', 'pending').limit(100).get();
      return NextResponse.json({ success: true, reports: q.docs.map(d => ({ id: d.id, ...d.data() })) });
    }
    if (!(await seller(u.uid))) return fail('Approved seller required', 403);
    const q = await adminDb.collection('cylinderPassports').where('ownerId', '==', u.uid).limit(500).get();
    return NextResponse.json({ success: true, cylinders: q.docs.map(d => ({ id: d.id, ...d.data() })) });
  } catch (e) { console.error('Cylinder passport GET', e); return fail('Unable to load records', 500); }
}
export async function POST(req: NextRequest) {
  const u = await identity(req);
  if (!u) return fail('Sign in required', 401);
  try {
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object') return fail('Invalid request', 400);
    if (b.action === 'review') {
      if (!admin(u)) return fail('Admin only', 403);
      if (typeof b.reportId !== 'string' || !/^[A-Za-z0-9]{20}$/.test(b.reportId) || !['approved','rejected'].includes(b.decision)) return fail('Invalid review', 400);
      const rr = adminDb.collection('cylinderTheftReports').doc(b.reportId);
      await adminDb.runTransaction(async tx => {
        const r = await tx.get(rr); const d = r.data();
        if (!d || d.status !== 'pending') throw new Error('Report is not pending');
        const cr = adminDb.collection('cylinderPassports').doc(d.cylinderId);
        const c = await tx.get(cr);
        if (!c.exists || c.data()?.ownerId !== d.reportedBy) throw new Error('Ownership changed');
        tx.update(rr, { status: b.decision, reviewedBy: u.uid, reviewedAt: FieldValue.serverTimestamp() });
        if (b.decision === 'approved') tx.update(cr, { theftStatus: 'reported_stolen', updatedAt: FieldValue.serverTimestamp() });
      });
      return NextResponse.json({ success: true });
    }
    if (!(await seller(u.uid))) return fail('Approved seller required', 403);
    if (b.action === 'matches') {
      const q = await adminDb.collection('cylinderMatchEvents').where('ownerId', '==', u.uid).limit(100).get();
      return NextResponse.json({ success: true, matches: q.docs.map(d => ({ id: d.id, cylinderId: d.data().cylinderId, createdAt: d.data().createdAt?.toDate?.()?.toISOString() || null })) });
    }
    if (b.action === 'check' || b.action === 'register') {
      if (typeof b.serial !== 'string' || b.serial.length > 80) return fail('Enter a valid serial', 400);
      const serial = normalize(b.serial);
      if (!/^[A-Z0-9./]{4,64}$/.test(serial)) return fail('Enter a valid serial (4–64 letters or numbers)', 400);
      const id = key(serial), ref = adminDb.collection('cylinderPassports').doc(id);
      if (b.action === 'check') {
        const snap = await ref.get(), d = snap.data();
        if (d?.theftStatus === 'reported_stolen') await recordMatch(id, u.uid);
        return NextResponse.json({ success: true, result: d?.theftStatus === 'reported_stolen' ? 'reported_stolen' : 'no_confirmed_report', registered: snap.exists });
      }
      const capacity = Number(b.capacityKg);
      if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 1000) return fail('Enter a valid capacity in kg', 400);
      const manufacturer = typeof b.manufacturer === 'string' ? b.manufacturer.trim().slice(0, 100) : '';
      if (!manufacturer) return fail('Manufacturer required', 400);
      await adminDb.runTransaction(async tx => {
        const s = await tx.get(ref);
        if (s.exists) throw new Error('Serial already registered; contact support for ownership disputes');
        tx.create(ref, { serialOriginal: b.serial.trim(), serialNormalized: serial, manufacturer, capacityKg: capacity, ownerId: u.uid, custodyId: u.uid, ownershipStatus: 'self_declared', theftStatus: 'none', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      });
      return NextResponse.json({ success: true, id });
    }
    if (b.action === 'report') {
      if (typeof b.id !== 'string' || !/^[a-f0-9]{64}$/.test(b.id)) return fail('Invalid cylinder', 400);
      const note = typeof b.note === 'string' ? b.note.trim().slice(0, 1000) : '';
      if (!note) return fail('Describe the incident', 400);
      const date = typeof b.incidentDate === 'string' ? b.incidentDate : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.now()) return fail('Enter a valid incident date', 400);
      const cr = adminDb.collection('cylinderPassports').doc(b.id);
      const rr = adminDb.collection('cylinderTheftReports').doc(b.id.slice(0,20));
      await adminDb.runTransaction(async tx => {
        const c = await tx.get(cr); const r = await tx.get(rr);
        if (!c.exists || c.data()?.ownerId !== u.uid) throw new Error('Cylinder not owned by this account');
        if (r.exists) throw new Error('Report already exists; contact support for review');
        tx.create(rr, { cylinderId: b.id, serial: c.data()?.serialOriginal, reportedBy: u.uid, incidentDate: date, note, status: 'pending', reportedAt: FieldValue.serverTimestamp() });
      });
      return NextResponse.json({ success: true, message: 'Report submitted for review' });
    }
    return fail('Unknown action', 400);
  } catch (e) {
    console.error('Cylinder passport POST', e);
    const message = e instanceof Error ? e.message : '';
    if (['Serial already registered; contact support for ownership disputes','Cylinder not owned by this account','Report already exists; contact support for review','Report is not pending','Ownership changed'].includes(message)) return fail(message, 409);
    return fail('Unable to complete request', 500);
  }
}
