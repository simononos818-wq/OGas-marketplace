import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebase-admin';
import type { WalletAccountType } from './types';

function accountDocumentId(uid: string, accountType: WalletAccountType): string {
  return `${accountType}_${createHash('sha256').update(uid, 'utf8').digest('hex').slice(0, 40)}`;
}

/**
 * Creates a zero-balance wallet account on demand. Safe to call repeatedly.
 * This does not move money or enable funding/spending.
 */
export async function ensureWalletAccount(
  uid: string,
  accountType: WalletAccountType,
): Promise<string> {
  if (!uid || typeof uid !== 'string' || uid.length > 128) {
    throw new Error('A valid authenticated uid is required');
  }
  if (accountType !== 'customer' && accountType !== 'seller') {
    throw new Error('Invalid wallet account type');
  }

  const accountId = accountDocumentId(uid, accountType);
  const accountRef = adminDb.collection('walletAccounts').doc(accountId);

  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(accountRef);
    if (snap.exists) {
      const account = snap.data() || {};
      if (account.ownerUid !== uid || account.accountType !== accountType || account.currency !== 'NGN') {
        throw new Error('Wallet account identity conflict');
      }
      return;
    }

    const now = FieldValue.serverTimestamp();
    tx.create(accountRef, {
      ownerUid: uid,
      accountType,
      currency: 'NGN',
      availableKobo: 0,
      pendingKobo: 0,
      reservedKobo: 0,
      status: 'active',
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
  });

  return accountId;
}
