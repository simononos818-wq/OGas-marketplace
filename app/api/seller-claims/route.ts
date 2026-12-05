import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().replace(/\\s+/g, ' ').slice(0, max) : '';
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in to submit a shop claim.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const businessName = clean(body?.businessName, 100);
    const contactName = clean(body?.contactName, 80);
    const phone = clean(body?.phone, 24);
    const town = clean(body?.town, 60);
    const address = clean(body?.address, 180);
    const notes = clean(body?.notes, 500);

    if (businessName.length < 2 || contactName.length < 2 || phone.replace(/\\D/g, '').length < 10 || town.length < 2) {
      return NextResponse.json({ success: false, message: 'Enter the shop name, your name, a valid phone number and town.' }, { status: 400 });
    }

    const existing = await adminDb.collection('sellerClaims')
      .where('ownerUid', '==', user.uid).limit(5).get();
    if (existing.size >= 5) {
      return NextResponse.json({ success: false, message: 'You have reached the claim request limit. Contact OGas support for help.' }, { status: 429 });
    }

    const claimId = createHash('sha256')
      .update([user.uid, businessName.toLowerCase(), phone.replace(/\\D/g, '')].join('|'))
      .digest('hex').slice(0, 40);
    const claimRef = adminDb.collection('sellerClaims').doc(claimId);
    const duplicate = await claimRef.get();
    if (duplicate.exists) {
      return NextResponse.json({ success: true, message: 'We already have this claim. Our team will contact you.' });
    }

    await claimRef.create({
      ownerUid: user.uid,
      ownerEmail: user.email || null,
      businessName,
      contactName,
      phone,
      town,
      address,
      notes,
      state: 'Delta',
      status: 'claim_submitted',
      source: 'ogas_app',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, message: 'Your claim has been submitted. OGas will contact you before your shop is listed or receives orders.' });
  } catch (error) {
    console.error('Seller claim submission failed:', error);
    return NextResponse.json({ success: false, message: 'We could not submit your claim. Please try again.' }, { status: 500 });
  }
}
