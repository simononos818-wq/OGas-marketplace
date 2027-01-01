import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../../lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Vercel Cron invokes this endpoint hourly. Configure CRON_SECRET in Vercel.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.get('authorization');
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const snapshot = await adminDb.collection('orders')
    .where('status', '==', 'delivered')
    .where('escrowStatus', '==', 'held')
    .get();

  let flagged = 0;
  for (const doc of snapshot.docs) {
    const order = doc.data();
    const due = order.escrowReviewDueAt?.toDate?.()
      || (order.escrowReviewDueAt ? new Date(order.escrowReviewDueAt) : null);
    if (!due || due.getTime() > now.getTime() || order.escrowReviewRequired === true) continue;

    await doc.ref.update({
      escrowReviewRequired: true,
      escrowReviewStatus: 'pending_review',
      escrowReviewFlaggedAt: now,
      updatedAt: now,
    });
    flagged++;
  }

  return NextResponse.json({ success: true, flagged });
}
