import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_EMAILS = ['simononos818@gmail.com'];
const STATUSES = ['new', 'contacted', 'info_requested', 'under_review', 'approved', 'rejected', 'closed'] as const;
type LeadStatus = typeof STATUSES[number];

const rate = new Map<string, { count: number; resetAt: number }>();
function allowed(ip: string) {
  const now = Date.now();
  const entry = rate.get(ip);
  if (!entry || entry.resetAt <= now) {
    rate.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count += 1;
  return true;
}

async function isAdmin(req: NextRequest) {
  const user = await requireUser(req);
  if (!user) return null;
  if (ADMIN_EMAILS.includes((user.email || '').toLowerCase())) return user;
  const snap = await adminDb.collection('users').doc(user.uid).get();
  return snap.data()?.role === 'admin' ? user : null;
}

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : '';
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!allowed(ip)) return NextResponse.json({ success: false, message: 'Please wait a minute before trying again.' }, { status: 429 });

    const body = await req.json().catch(() => ({}));
    // Honeypot: bots fill this hidden field; silently accept without storing.
    if (clean(body.website, 200)) return NextResponse.json({ success: true });
    const leadType = clean(body.leadType, 40) || 'supplier_partner';
    const businessType = clean(body.businessType, 60);
    const businessName = clean(body.businessName, 120);
    const contactName = clean(body.contactName, 100);
    const phone = clean(body.phone, 30);
    const location = clean(body.location, 120);
    const email = clean(body.email, 160);
    const message = clean(body.message, 1000);

    const validSupplierTypes = ['lpg_plant', 'depot', 'distributor', 'cylinder_supplier', 'logistics', 'finance', 'other'];
    if (!['supplier_partner', 'seller_interest'].includes(leadType) || (leadType === 'supplier_partner' && !validSupplierTypes.includes(businessType)) || (leadType === 'seller_interest' && businessType !== 'retailer')) {
      return NextResponse.json({ success: false, message: 'Choose the type of business you represent.' }, { status: 400 });
    }
    if (businessName.length < 2 || contactName.length < 2 || phone.replace(/\D/g, '').length < 10 || location.length < 2) {
      return NextResponse.json({ success: false, message: 'Please provide your business name, contact name, valid phone number and location.' }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: false, message: 'Enter a valid email address or leave it blank.' }, { status: 400 });
    }

    const ref = await adminDb.collection('partnerLeads').add({
      leadType,
      businessType,
      businessName,
      contactName,
      phone,
      email: email || null,
      location,
      message: message || null,
      source: 'conversational_homepage',
      status: 'new',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true, leadId: ref.id, message: 'Thank you. The OGas partnerships team will contact you.' }, { status: 201 });
  } catch (error) {
    console.error('partner lead submission failed:', error);
    return NextResponse.json({ success: false, message: 'We could not submit your details. Please try again or contact OGas support.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const user = await isAdmin(req);
    if (!user) return NextResponse.json({ success: false, message: 'Admins only.' }, { status: 403 });
    const snap = await adminDb.collection('partnerLeads').orderBy('createdAt', 'desc').limit(250).get();
    const leads = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null,
        updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || null,
      };
    });
    return NextResponse.json({ success: true, leads }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('partner lead list failed:', error);
    return NextResponse.json({ success: false, message: 'Could not load partner leads.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await isAdmin(req);
    if (!user) return NextResponse.json({ success: false, message: 'Admins only.' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const id = clean(body.id, 128);
    const status = clean(body.status, 40) as LeadStatus;
    const note = clean(body.note, 1000);
    if (!id || !STATUSES.includes(status)) {
      return NextResponse.json({ success: false, message: 'A valid lead and status are required.' }, { status: 400 });
    }
    const ref = adminDb.collection('partnerLeads').doc(id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ success: false, message: 'Lead not found.' }, { status: 404 });
    await ref.update({
      status,
      ...(note ? { lastContactNote: note } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: user.uid,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('partner lead update failed:', error);
    return NextResponse.json({ success: false, message: 'Could not update this lead.' }, { status: 500 });
  }
}
