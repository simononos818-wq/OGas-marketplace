import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../lib/firebase-admin';
import { requireUser } from '../../../lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Lazily expire only the caller's own unpaid orders after the payment window.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const orderIds: string[] = Array.isArray(body.orderIds)
      ? body.orderIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0).slice(0, 50)
      : [];
    let expiredCount = 0;

    for (const id of orderIds) {
      try {
        const ref = adminDb.collection('orders').doc(id);
        const expired = await adminDb.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return false;

          const order: any = snap.data();
          if (order.buyerId !== user.uid && order.sellerId !== user.uid) return false;
          if (order.paymentStatus !== 'pending' || order.status !== 'pending_payment') return false;

          const now = Date.now();
          const expiresAt = order.expiresAt?.toMillis
            ? order.expiresAt.toMillis()
            : order.expiresAt
              ? new Date(order.expiresAt).getTime()
              : null;
          const updatedAt = order.updatedAt?.toMillis
            ? order.updatedAt.toMillis()
            : new Date(order.updatedAt || 0).getTime();
          const stale = expiresAt != null
            ? Number.isFinite(expiresAt) && expiresAt < now
            : updatedAt < now - 30 * 60 * 1000;

          if (!stale) return false;

          tx.update(ref, {
            status: 'expired',
            paymentStatus: 'expired',
            escrowStatus: 'expired',
            expiredAt: new Date(now),
            updatedAt: new Date(now),
          });
          return true;
        });

        if (expired) expiredCount += 1;
      } catch (error) {
        console.error('expire failed for', id, error);
      }
    }

    return NextResponse.json({ success: true, expired: expiredCount });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
