import { getApps } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { adminDb } from '@/lib/firebase-admin';

export async function sendSellerOrderPush(
  sellerId: string,
  orderId: string,
  title: string,
  body: string,
): Promise<{ sent: boolean; successCount?: number }> {
  try {
    if (!sellerId || !orderId) return { sent: false };
    const app = getApps()[0];
    if (!app) return { sent: false };

    const [sellerSnap, legacyTokensSnap] = await Promise.all([
      adminDb.collection('sellers').doc(sellerId).get(),
      adminDb.collection('userTokens').doc(sellerId).get(),
    ]);
    const seller = sellerSnap.data() || {};
    const legacy = legacyTokensSnap.data() || {};
    const tokens = [...new Set([
      ...(Array.isArray(seller.fcmTokens) ? seller.fcmTokens : []),
      seller.fcmToken,
      ...(Array.isArray(legacy.tokens) ? legacy.tokens : []),
    ].filter((token) => typeof token === 'string' && token.length > 20))].slice(0, 500);
    if (!tokens.length) return { sent: false };

    const link = `https://www.ogaslpgmarketplace.com/seller/dashboard?order=${encodeURIComponent(orderId)}`;
    const result = await getMessaging(app).sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: { orderId, kind: 'seller_order', url: link },
      webpush: {
        headers: { Urgency: 'high' },
        notification: {
          title,
          body,
          icon: 'https://www.ogaslpgmarketplace.com/ogas-icon.svg',
          badge: 'https://www.ogaslpgmarketplace.com/ogas-icon.svg',
          tag: 'ogas-order-' + orderId,
          renotify: true,
          requireInteraction: true,
          vibrate: [500, 200, 500, 200, 800],
        },
        fcmOptions: { link },
      },
    });

    const invalid = result.responses.flatMap((response, index) => {
      const code = response.error?.code || '';
      return !response.success && (
        code.includes('registration-token-not-registered') ||
        code.includes('invalid-registration-token')
      ) ? [tokens[index]] : [];
    });
    if (invalid.length) {
      await adminDb.collection('sellers').doc(sellerId).update({
        fcmTokens: (seller.fcmTokens || []).filter((token: string) => !invalid.includes(token)),
        ...(seller.fcmToken && invalid.includes(seller.fcmToken) ? { fcmToken: null } : {}),
      }).catch(() => {});
    }
    return { sent: result.successCount > 0, successCount: result.successCount };
  } catch (error) {
    console.error('Seller push delivery failed:', error);
    return { sent: false };
  }
}
