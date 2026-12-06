import { NextRequest, NextResponse } from 'next/server';
import { POST as recordWalkinSale } from '../walkin-sale/route';

// Backward-compatible adapter. Legacy clients now share the same atomic
// order, receipt, idempotency and inventory transaction as Seller Studio.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const headers = new Headers(req.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  const forwarded = new NextRequest(req.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      shopId: body?.shopId,
      kg: body?.kg,
      totalAmount: body?.amount,
      paymentType: body?.paymentType,
      buyerPhone: body?.customerPhone,
      clientSaleId: body?.clientSaleId,
    }),
  });
  return recordWalkinSale(forwarded);
}
