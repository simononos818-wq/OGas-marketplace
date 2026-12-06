import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../../lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ token: string }>;
};

function notFound() {
  return NextResponse.json(
    { success: false, message: 'Receipt not found' },
    {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}

export async function GET(
  _req: NextRequest,
  context: RouteContext
) {
  try {
    const { token } = await context.params;

    if (!/^wr_[A-Za-z0-9_-]{43}$/.test(token)) {
      return notFound();
    }

    const snapshot = await adminDb
      .collection('orders')
      .where('publicReceiptToken', '==', token)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return notFound();
    }

    const order = snapshot.docs[0].data();

    if (
      order.source !== 'walkin' ||
      order.walkin !== true ||
      order.status !== 'completed' ||
      !(
        (order.paymentMethod === 'cash' && order.cashCollected === true) ||
        (order.paymentMethod === 'transfer' && order.transferConfirmed === true)
      )
    ) {
      return notFound();
    }

    const kgDelivered = Number(order.kgDelivered);
    const pricePerKg = Number(order.pricePerKg);
    const totalAmount = Number(order.totalAmount ?? order.total);

    if (
      !Number.isFinite(kgDelivered) ||
      kgDelivered <= 0 ||
      !Number.isFinite(pricePerKg) ||
      pricePerKg <= 0 ||
      !Number.isFinite(totalAmount) ||
      totalAmount <= 0 ||
      Math.abs(totalAmount - Math.round(kgDelivered * pricePerKg)) > 1
    ) {
      return notFound();
    }

    const createdAt = order.createdAt;
    const date =
      createdAt && typeof createdAt.toDate === 'function'
        ? createdAt.toDate()
        : createdAt instanceof Date
          ? createdAt
          : null;

    return NextResponse.json(
      {
        success: true,
        receipt: {
          receiptNumber: String(order.shortId || snapshot.docs[0].id.slice(-6).toUpperCase()),
          sellerName: String(order.sellerName || 'OGas Seller'),
          kgDelivered,
          pricePerKg,
          totalAmount,
          deliveryType: 'Pickup',
          paymentMethod: order.paymentMethod === 'transfer' ? 'Bank transfer' : 'Cash',
          cashCollected: order.cashCollected === true,
          createdAt: date && !Number.isNaN(date.getTime())
            ? date.toISOString()
            : null,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  } catch (error) {
    console.error('Public walk-in receipt lookup failed:', error);
    return notFound();
  }
}
