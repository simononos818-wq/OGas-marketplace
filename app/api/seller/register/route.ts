import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function text(value: unknown, max = 160): string {
  return String(value ?? '').trim().slice(0, max);
}

function validPhotoUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname === 'firebasestorage.googleapis.com' ||
       url.hostname.endsWith('.firebasestorage.app') ||
       url.hostname === 'storage.googleapis.com');
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in again to submit your store.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const input = body?.seller;
    if (!input || typeof input !== 'object') {
      return NextResponse.json({ success: false, message: 'Seller application details are missing.' }, { status: 400 });
    }

    const businessName = text(input.businessName, 120);
    const phone = text(input.phone, 24);
    const address = text(input.address, 240);
    const landmark = text(input.landmark, 160);
    const sellerType = text(input.sellerType, 40) || 'neighbourhood';
    const hours = text(input.hours, 80) || '8am - 8pm';
    const location = input.location;
    const photos = input.photos || {};
    const prices = input.prices || {};
    const lat = Number(location?.lat);
    const lng = Number(location?.lng);
    const accuracy = Number(location?.accuracy);

    if (!businessName || !phone || !address) {
      return NextResponse.json({ success: false, message: 'Enter your business name, phone number and address.' }, { status: 400 });
    }
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      return NextResponse.json({ success: false, message: 'A valid shop location is required.' }, { status: 400 });
    }
    if (!validPhotoUrl(photos.front) || !validPhotoUrl(photos.stock)) {
      return NextResponse.json({ success: false, message: 'Both shop and stock photos must finish uploading before submission.' }, { status: 400 });
    }

    const sellerRef = adminDb.collection('sellers').doc(user.uid);
    const userRef = adminDb.collection('users').doc(user.uid);
    const [sellerSnap, userSnap, phoneMatches] = await Promise.all([
      sellerRef.get(),
      userRef.get(),
      adminDb.collection('sellers').where('phone', '==', phone).limit(3).get(),
    ]);
    if (phoneMatches.docs.some((doc) => doc.id !== user.uid)) {
      return NextResponse.json({ success: false, message: 'This phone number is already attached to another OGas seller application.' }, { status: 409 });
    }
    const existingSeller = sellerSnap.data() || {};

    if (sellerSnap.exists && existingSeller.isApproved === true && existingSeller.sellerStatus !== 'rejected' && existingSeller.status !== 'rejected') {
      return NextResponse.json({ success: false, message: 'This account already has an approved OGas store. Contact support if you need to update it.' }, { status: 409 });
    }

    const now = new Date();
    const existingUser = userSnap.data() || {};
    const batch = adminDb.batch();

    // The server owns role/status fields. A client can submit application data,
    // but can never set its own approval state or privileges.
    batch.set(sellerRef, {
      uid: user.uid,
      businessName,
      sellerType,
      phone,
      landmark,
      address,
      location: {
        lat,
        lng,
        accuracy: Number.isFinite(accuracy) ? Math.max(0, accuracy) : 0,
        source: location?.manual ? 'manual_pin' : 'gps',
        confirmedAt: now.toISOString(),
      },
      stockKg: Math.max(0, Number(input.stockKg) || 0),
      prices: {
        '3kg': Math.max(0, Number(prices['3kg']) || 0),
        '6kg': Math.max(0, Number(prices['6kg']) || 0),
        '12.5kg': Math.max(0, Number(prices['12.5kg']) || 0),
      },
      hours,
      offersDelivery: input.offersDelivery === true,
      photos: { front: photos.front, stock: photos.stock },
      photosPending: false,
      status: 'pending',
      sellerStatus: 'pending',
      verified: false,
      isVerified: false,
      isApproved: false,
      isActive: false,
      level: 3,
      gates: {
        profile: true,
        location: true,
        photos: true,
        bankLinked: false,
        approved: false,
      },
      verificationFlags: input.verificationFlags && typeof input.verificationFlags === 'object'
        ? input.verificationFlags
        : {},
      ...(sellerSnap.exists ? {} : { createdAt: now }),
      updatedAt: now,
      rejectionReason: FieldValue.delete(),
      rejectedAt: FieldValue.delete(),
      rejectedBy: FieldValue.delete(),
      approvedAt: FieldValue.delete(),
      approvedBy: FieldValue.delete(),
    }, { merge: true });

    batch.set(userRef, {
      // Preserve a trusted admin role if this is an admin account.
      role: existingUser.role === 'admin' ? 'admin' : 'seller',
      sellerStatus: 'pending',
      phone,
      updatedAt: now,
      ...(userSnap.exists ? {} : { createdAt: now }),
    }, { merge: true });

    await batch.commit();

    return NextResponse.json({ success: true, status: 'pending', message: 'Your store application has been submitted for OGas review.' });
  } catch (error) {
    console.error('seller registration failed:', error);
    return NextResponse.json({ success: false, message: 'We could not submit your application. Your uploaded photos are safe — please try again.' }, { status: 500 });
  }
}
