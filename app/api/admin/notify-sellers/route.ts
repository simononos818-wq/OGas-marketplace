import { NextRequest, NextResponse } from 'next/server';
import { getMessaging } from 'firebase-admin/messaging';
import { adminDb } from '@/lib/firebase-admin';
import { requireUser } from '@/lib/require-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_EMAILS = ['simononos818@gmail.com'];
const CAMPAIGN_ID = 'seller-reactivation-dec-2026-v1';
const TITLE = 'Your OGas seller registration is waiting';
const MESSAGE =
  'You started joining OGas as a seller but did not finish. Your shop can still join our LPG marketplace. Tap to continue your registration. We are ready to help you complete the process.';
const REGISTER_URL = 'https://www.ogaslpgmarketplace.com/seller/register';

type Recipient = {
  id: string;
  user: Record<string, any>;
  seller: Record<string, any>;
};

function isApproved(seller: Record<string, any>) {
  return seller.isApproved === true ||
    seller.isVerified === true ||
    seller.verified === true ||
    seller.sellerStatus === 'approved' ||
    seller.status === 'approved';
}

function isRejected(seller: Record<string, any>) {
  return seller.sellerStatus === 'rejected' ||
    seller.status === 'rejected' ||
    seller.rejectedAt != null;
}

function collectTokens(user: Record<string, any>, seller: Record<string, any>) {
  const userTokens = Array.isArray(user.tokens) ? user.tokens : [];
  const sellerTokens = Array.isArray(seller.fcmTokens) ? seller.fcmTokens : [];
  return [...new Set([
    ...userTokens,
    ...sellerTokens,
    user.fcmToken,
    seller.fcmToken,
  ].filter((token): token is string => typeof token === 'string' && token.length > 20))].slice(0, 500);
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    let isAdmin = ADMIN_EMAILS.includes((user.email || '').toLowerCase());
    if (!isAdmin) {
      const adminSnap = await adminDb.collection('users').doc(user.uid).get();
      isAdmin = adminSnap.data()?.role === 'admin';
    }
    if (!isAdmin) {
      return NextResponse.json({ success: false, message: 'Admins only' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const target = body.target === 'no_bank' ? 'no_bank' : 'pending';
    const usersSnap = await adminDb.collection('users').where('role', '==', 'seller').get();

    const recipients: Recipient[] = [];
    for (const userDoc of usersSnap.docs) {
      const userData = userDoc.data();
      const sellerSnap = await adminDb.collection('sellers').doc(userDoc.id).get();
      const sellerData = sellerSnap.data() || {};

      if (target === 'pending') {
        // Includes seller accounts that never created sellers/{uid}, as well as
        // applications still awaiting review. Never message active or rejected sellers.
        if (isApproved(sellerData) || isRejected(sellerData) ||
            userData.sellerStatus === 'approved' || userData.sellerStatus === 'rejected') continue;
      } else {
        const hasBank = Boolean(
          sellerData.bankDetails?.accountNumber ||
          sellerData.bankDetails?.recipientCode ||
          sellerData.accountNumber ||
          sellerData.paystackRecipientCode
        );
        if (!isApproved(sellerData) || hasBank) continue;
      }

      recipients.push({ id: userDoc.id, user: userData, seller: sellerData });
    }

    let targeted = 0;
    let inAppCreated = 0;
    let pushSent = 0;
    let pushFailed = 0;
    let noPushToken = 0;
    let alreadyDelivered = 0;

    for (const recipient of recipients) {
      const notificationRef = adminDb.collection('notifications').doc(
        target === 'pending' ? `${CAMPAIGN_ID}-${recipient.id}` : `seller-payout-reminder-${recipient.id}`
      );
      const existing = await notificationRef.get();
      if (!existing.exists) {
        await notificationRef.create({
          userId: recipient.id,
          title: target === 'pending' ? TITLE : 'Complete your OGas payout setup',
          body: target === 'pending' ? MESSAGE : 'Your OGas seller account is approved. Add your payout account to receive payments.',
          type: target === 'pending' ? 'seller_reactivation' : 'seller_payout_reminder',
          route: target === 'pending' ? '/seller/register' : '/seller/dashboard',
          read: false,
          campaignId: target === 'pending' ? CAMPAIGN_ID : 'seller-payout-reminder',
          createdAt: new Date(),
        });
        inAppCreated++;
      }

      targeted++;
      const currentNotification = await notificationRef.get();
      if (currentNotification.data()?.pushSentAt) {
        alreadyDelivered++;
        continue;
      }

      const userTokenDoc = await adminDb.collection('userTokens').doc(recipient.id).get();
      const tokens = collectTokens(userTokenDoc.data() || {}, recipient.seller);
      if (!tokens.length) {
        noPushToken++;
        continue;
      }

      try {
        const result = await getMessaging().sendEachForMulticast({
          tokens,
          notification: {
            title: target === 'pending' ? TITLE : 'Finish your OGas payout setup',
            body: target === 'pending' ? MESSAGE : 'Your OGas seller account is approved. Open Seller Studio to add your payout account.',
          },
          data: {
            kind: target === 'pending' ? 'seller_reactivation' : 'seller_payout_reminder',
            url: target === 'pending' ? REGISTER_URL : 'https://www.ogaslpgmarketplace.com/seller/dashboard',
          },
          webpush: {
            headers: { Urgency: 'normal' },
            notification: {
              icon: 'https://www.ogaslpgmarketplace.com/ogas-icon.svg',
              badge: 'https://www.ogaslpgmarketplace.com/ogas-icon.svg',
              tag: `ogas-${target}-${recipient.id}`,
              renotify: false,
              requireInteraction: true,
            },
            fcmOptions: {
              link: target === 'pending' ? REGISTER_URL : 'https://www.ogaslpgmarketplace.com/seller/dashboard',
            },
          },
        });

        if (result.successCount > 0) {
          pushSent += result.successCount;
          await notificationRef.set({
            pushSentAt: new Date(),
            pushSuccessCount: result.successCount,
            pushFailureCount: result.failureCount,
          }, { merge: true });
        } else {
          pushFailed++;
          await notificationRef.set({
            pushLastAttemptAt: new Date(),
            pushFailureCount: result.failureCount,
          }, { merge: true });
        }
      } catch (pushError) {
        pushFailed++;
        console.error('Seller reactivation push failed for', recipient.id, pushError);
        await notificationRef.set({ pushLastAttemptAt: new Date() }, { merge: true });
      }
    }

    return NextResponse.json({
      success: true,
      target,
      targeted,
      inAppCreated,
      pushSent,
      pushFailed,
      noPushToken,
      alreadyDelivered,
      message: 'Reactivation notifications have been queued in OGas. Push delivery depends on a registered device token and notification permission.',
    });
  } catch (error) {
    console.error('notify-sellers error:', error);
    return NextResponse.json({ success: false, message: 'Could not send seller reactivation notifications' }, { status: 500 });
  }
}
