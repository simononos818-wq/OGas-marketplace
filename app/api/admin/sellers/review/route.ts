import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireAdmin } from '@/lib/require-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Verified OGas admin access is required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const sellerId = String(body.sellerId || '').trim();
    const action = body.action;
    const reason = String(body.reason || 'Application did not meet requirements').trim().slice(0, 500);

    if (!sellerId || sellerId.length > 128 || !['approve', 'reject'].includes(action)) {
      return NextResponse.json({ success: false, message: 'A valid seller and review action are required.' }, { status: 400 });
    }

    const sellerRef = adminDb.collection('sellers').doc(sellerId);
    const userRef = adminDb.collection('users').doc(sellerId);
    const sellerSnap = await sellerRef.get();
    if (!sellerSnap.exists) {
      return NextResponse.json({ success: false, message: 'Seller application not found.' }, { status: 404 });
    }

    const now = new Date();
    const batch = adminDb.batch();

    if (action === 'approve') {
      batch.set(sellerRef, {
        isApproved: true,
        sellerStatus: 'approved',
        status: 'approved',
        statusBadge: 'Verified Seller',
        verified: true,
        isVerified: true,
        isActive: true,
        gates: { approved: true },
        approvedAt: now,
        approvedBy: admin.uid,
        updatedAt: now,
        rejectionReason: null,
      }, { merge: true });

      batch.set(userRef, {
        role: 'seller',
        sellerStatus: 'approved',
        approvedAt: now,
        approvedBy: admin.uid,
        rejectionReason: null,
      }, { merge: true });
    } else {
      batch.set(sellerRef, {
        isApproved: false,
        sellerStatus: 'rejected',
        status: 'rejected',
        statusBadge: 'Application Rejected',
        verified: false,
        isVerified: false,
        isActive: false,
        gates: { approved: false },
        rejectedAt: now,
        rejectedBy: admin.uid,
        rejectionReason: reason,
        updatedAt: now,
      }, { merge: true });

      batch.set(userRef, {
        role: 'seller',
        sellerStatus: 'rejected',
        rejectedAt: now,
        rejectedBy: admin.uid,
        rejectionReason: reason,
      }, { merge: true });
    }

    const auditRef = adminDb.collection('sellerReviewAudit').doc();
    batch.set(auditRef, {
      sellerId,
      action,
      reason: action === 'reject' ? reason : null,
      adminUid: admin.uid,
      createdAt: now,
    });

    await batch.commit();

    return NextResponse.json({ success: true, sellerId, action, reviewedAt: now.toISOString() });
  } catch (error) {
    console.error('seller review failed:', error);
    return NextResponse.json({ success: false, message: 'Seller review could not be completed. No partial approval was applied.' }, { status: 500 });
  }
}
