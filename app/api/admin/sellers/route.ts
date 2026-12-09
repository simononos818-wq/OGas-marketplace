import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../../lib/firebase-admin';
import { requireUser } from '../../../../lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_EMAIL = 'simononos818@gmail.com';

function forbidden() {
  return NextResponse.json(
    { success: false, message: 'Admin access required' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(req: NextRequest) {
  const actor = await requireUser(req);
  if (!actor) {
    return NextResponse.json(
      { success: false, message: 'Sign in required' },
      { status: 401 },
    );
  }

  const isAdmin =
    actor.admin === true ||
    (actor.emailVerified === true &&
      actor.email?.toLowerCase() === ADMIN_EMAIL);

  if (!isAdmin) return forbidden();

  const body = await req.json().catch(() => null);
  const sellerId = typeof body?.sellerId === 'string' ? body.sellerId.trim() : '';
  const action = body?.action;
  const reason =
    typeof body?.reason === 'string'
      ? body.reason.trim().slice(0, 500)
      : 'Application did not meet requirements';

  if (!sellerId || sellerId.length > 128 || !['approve', 'reject'].includes(action)) {
    return NextResponse.json(
      { success: false, message: 'Invalid seller action' },
      { status: 400 },
    );
  }

  const sellerRef = adminDb.collection('sellers').doc(sellerId);
  const userRef = adminDb.collection('users').doc(sellerId);
  const now = new Date();

  try {
    await adminDb.runTransaction(async (tx) => {
      const [sellerSnap, userSnap] = await Promise.all([
        tx.get(sellerRef),
        tx.get(userRef),
      ]);

      if (!sellerSnap.exists) {
        throw new Error('SELLER_NOT_FOUND');
      }

      const userData = userSnap.data() || {};
      if (action === 'approve') {
        tx.set(
          sellerRef,
          {
            isApproved: true,
            sellerStatus: 'approved',
            status: 'approved',
            statusBadge: 'Verified Seller',
            verified: true,
            isVerified: true,
            isActive: true,
            approvedAt: now,
            approvedBy: actor.uid,
            rejectionReason: null,
            updatedAt: now,
          },
          { merge: true },
        );
        tx.set(
          userRef,
          {
            role: userData.role === 'admin' ? 'admin' : 'seller',
            sellerStatus: 'approved',
            approvedAt: now,
            approvedBy: actor.uid,
            rejectionReason: null,
            updatedAt: now,
          },
          { merge: true },
        );
      } else {
        tx.set(
          sellerRef,
          {
            isApproved: false,
            sellerStatus: 'rejected',
            status: 'rejected',
            statusBadge: 'Application Rejected',
            verified: false,
            isVerified: false,
            isActive: false,
            rejectedAt: now,
            rejectedBy: actor.uid,
            rejectionReason: reason,
            updatedAt: now,
          },
          { merge: true },
        );
        tx.set(
          userRef,
          {
            sellerStatus: 'rejected',
            rejectedAt: now,
            rejectedBy: actor.uid,
            rejectionReason: reason,
            updatedAt: now,
          },
          { merge: true },
        );
      }
    });

    return NextResponse.json({
      success: true,
      sellerId,
      status: action === 'approve' ? 'approved' : 'rejected',
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'SELLER_NOT_FOUND') {
      return NextResponse.json(
        { success: false, message: 'Seller not found' },
        { status: 404 },
      );
    }
    console.error('Admin seller status update failed:', error);
    return NextResponse.json(
      { success: false, message: 'Could not update seller status' },
      { status: 500 },
    );
  }
}
