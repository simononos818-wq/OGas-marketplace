import { NextRequest } from 'next/server';
import { POST as recordWalkinSale } from '../walkin-sale/route';

// Backward-compatible adapter: all walk-in entry points now use the same
// transaction that creates the order/receipt and deducts seller inventory.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const forwarded = new NextRequest(req.url, {
    method: 'POST',
    headers: req.headers,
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
