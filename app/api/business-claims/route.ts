import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { getDirectoryBusiness } from '@/lib/business-directory';
import { FieldValue } from 'firebase-admin/firestore';

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get('authorization') || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return NextResponse.json({ error: 'Sign in to submit a business claim.' }, { status: 401 });

    let decoded;
    try { decoded = await adminAuth.verifyIdToken(match[1]); }
    catch { return NextResponse.json({ error: 'Your session has expired. Sign in again.' }, { status: 401 }); }

    const body = await request.json();
    const slug = clean(body.slug, 100);
    const business = getDirectoryBusiness(slug);
    if (!business) return NextResponse.json({ error: 'Business listing not found.' }, { status: 404 });

    const contactName = clean(body.contactName, 120);
    const phone = clean(body.phone, 30);
    const relationship = clean(body.relationship, 50);
    const proofNotes = clean(body.proofNotes, 1200);
    if (contactName.length < 2 || phone.length < 7 || proofNotes.length < 10) {
      return NextResponse.json({ error: 'Please provide your name, a valid contact number and enough detail for us to review your authority.' }, { status: 400 });
    }
    if (!['Owner', 'Director', 'Manager', 'Authorised representative'].includes(relationship)) {
      return NextResponse.json({ error: 'Select a valid relationship to the business.' }, { status: 400 });
    }

    const claimId = slug + '_' + decoded.uid;
    await adminDb.collection('businessClaims').doc(claimId).create({
      businessSlug: slug,
      businessName: business.name,
      businessAddress: business.address,
      claimantUid: decoded.uid,
      claimantEmail: decoded.email || null,
      contactName,
      phone,
      relationship,
      proofNotes,
      status: 'pending_review',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, status: 'pending_review' }, { status: 201 });
  } catch (error: any) {
    if (error?.code === 6 || error?.code === 'already-exists') {
      return NextResponse.json({ error: 'You already submitted a claim for this business. OGas will review it.' }, { status: 409 });
    }
    console.error('Business claim submission failed:', error);
    return NextResponse.json({ error: 'We could not submit your claim right now. Please try again later.' }, { status: 500 });
  }
}
