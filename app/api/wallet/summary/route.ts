import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '../../../../lib/firebase-admin';
import { requireUser } from '../../../../lib/require-user';
import { ensureWalletAccount } from '../../../../lib/wallet/accounts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ success: false, message: 'Sign in required' }, { status: 401 });
    }

    // Provision empty sub-ledgers only. This endpoint never accepts or moves money.
    const customerAccountId = await ensureWalletAccount(user.uid, 'customer');
    const sellerProfile = await adminDb.collection('sellers').doc(user.uid).get();
    const sellerAccountId = sellerProfile.exists
      ? await ensureWalletAccount(user.uid, 'seller')
      : null;

    const accountRefs = [
      adminDb.collection('walletAccounts').doc(customerAccountId).get(),
      ...(sellerAccountId
        ? [adminDb.collection('walletAccounts').doc(sellerAccountId).get()]
        : []),
    ];
    const [customerSnap, sellerSnap] = await Promise.all(accountRefs);

    // Order in the query so the 25 returned records are actually the newest.
    // If the composite index is not deployed yet, keep balances available and
    // report history as temporarily unavailable.
    let historyUnavailable = false;
    let journalDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    try {
      const journalSnap = await adminDb.collection('walletJournals')
        .where('ownerUid', '==', user.uid)
        .orderBy('createdAt', 'desc')
        .limit(25)
        .get();
      journalDocs = journalSnap.docs;
    } catch (error) {
      console.error('wallet history failed', error);
      historyUnavailable = true;
    }

    // Gas Points are rewards, never part of the naira cash ledger.
    const userSnap = await adminDb.collection('users').doc(user.uid).get();
    const rawGasPoints = userSnap.data()?.gasPoints;
    const gasPoints =
      typeof rawGasPoints === 'number' &&
      Number.isSafeInteger(rawGasPoints) &&
      rawGasPoints >= 0
        ? rawGasPoints
        : 0;

    const safeAmount = (value: unknown) =>
      typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    const toAccount = (snap: FirebaseFirestore.DocumentSnapshot) => {
      const data = snap.data() || {};
      return {
        availableKobo: safeAmount(data.availableKobo),
        pendingKobo: safeAmount(data.pendingKobo),
        reservedKobo: safeAmount(data.reservedKobo),
        currency: data.currency === 'NGN' ? 'NGN' : 'NGN',
        status: data.status === 'active' ? 'active' : 'restricted',
      };
    };

    const transactions = journalDocs.map((doc) => {
      const data = doc.data();
      const createdAt = data.createdAt?.toDate?.();
      return {
        id: doc.id,
        eventType: typeof data.eventType === 'string' ? data.eventType : 'wallet_activity',
        amountKobo: safeAmount(data.amountKobo),
        currency: 'NGN',
        status: data.status === 'posted' ? 'posted' : 'processing',
        createdAt: createdAt ? createdAt.toISOString() : null,
      };
    });

    return NextResponse.json({
      success: true,
      mode: 'preview',
      fundingEnabled: false,
      spendingEnabled: false,
      withdrawalsEnabled: false,
      customer: toAccount(customerSnap),
      seller: sellerSnap ? toAccount(sellerSnap) : null,
      transactions,
      historyUnavailable,
      gasPoints,
    });
  } catch (error) {
    console.error('wallet summary failed', error);
    return NextResponse.json(
      { success: false, message: 'Wallet is temporarily unavailable' },
      { status: 500 },
    );
  }
}
