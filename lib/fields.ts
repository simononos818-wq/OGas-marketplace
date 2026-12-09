/** Canonical field names + dual-read for older documents. */

export function orderTotal(data: Record<string, any> | null | undefined): number {
  if (!data) return 0;
  const n = Number(data.total ?? data.totalAmount ?? data.totalPrice ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function orderBuyerId(data: Record<string, any> | null | undefined): string {
  if (!data) return '';
  return String(data.buyerId || data.userId || '');
}

/**
 * Approval is an explicit, administrator-controlled state.
 * Legacy verified flags alone must never grant marketplace access.
 */
export function sellerVerified(data: Record<string, any> | null | undefined): boolean {
  if (!data || data.isApproved !== true) return false;
  return data.sellerStatus === 'approved' || data.status === 'approved';
}

export function formatNaira(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return `₦${Math.round(v).toLocaleString()}`;
}
