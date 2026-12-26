import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebase-admin';
import { assertPositiveKobo } from './money';
import type { PostWalletJournalInput, PostWalletJournalResult, WalletBucket } from './types';

function stableId(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function isWalletBucket(value: unknown): value is WalletBucket {
  return value === 'available' || value === 'pending' || value === 'reserved';
}

/**
 * Posts one balanced, immutable journal and updates wallet read-model balances
 * atomically. This is an internal server-only primitive; never expose it as a
 * generic client-controlled credit/debit endpoint.
 *
 * All wallet accounts are liability sub-ledgers, so credits increase and
 * debits decrease their selected balance bucket.
 */
export async function postWalletJournal(
  input: PostWalletJournalInput,
): Promise<PostWalletJournalResult> {
  if (!input.idempotencyKey || input.idempotencyKey.length > 500) {
    throw new Error('A valid idempotencyKey is required');
  }
  if (!input.sourceReference || input.sourceReference.length > 200) {
    throw new Error('A valid sourceReference is required');
  }
  assertPositiveKobo(input.amountKobo);
  if (input.currency && input.currency !== 'NGN') {
    throw new Error('Only NGN wallet journals are supported');
  }
  if (!Array.isArray(input.postings) || input.postings.length < 2 || input.postings.length > 20) {
    throw new Error('A journal must contain between 2 and 20 postings');
  }

  let debits = 0;
  let credits = 0;
  const bucketDeltas = new Map<string, { accountId: string; bucket: WalletBucket; delta: number; expectedType?: string }>();

  for (const posting of input.postings) {
    assertPositiveKobo(posting.amountKobo, 'posting.amountKobo');
    if (!posting.ledgerAccount || posting.ledgerAccount.length > 120) {
      throw new Error('Every posting requires a valid ledgerAccount');
    }
    if (posting.side === 'debit') debits += posting.amountKobo;
    else if (posting.side === 'credit') credits += posting.amountKobo;
    else throw new Error('Invalid posting side');

    if (posting.walletAccountId) {
      if (!isWalletBucket(posting.walletBucket) || (posting.expectedAccountType !== 'customer' && posting.expectedAccountType !== 'seller')) {
        throw new Error('Wallet postings require a valid walletBucket and expectedAccountType');
      }
      const key = `${posting.walletAccountId}:${posting.walletBucket}`;
      const current = bucketDeltas.get(key) || {
        accountId: posting.walletAccountId,
        bucket: posting.walletBucket,
        delta: 0,
        expectedType: posting.expectedAccountType,
      };
      current.delta += posting.side === 'credit' ? posting.amountKobo : -posting.amountKobo;
      if (current.expectedType && posting.expectedAccountType && current.expectedType !== posting.expectedAccountType) {
        throw new Error('Conflicting wallet account types in journal');
      }
      bucketDeltas.set(key, current);
    } else if (posting.walletBucket || posting.expectedAccountType) {
      throw new Error('Wallet bucket/type requires walletAccountId');
    }
  }

  if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits) || debits !== credits || debits !== input.amountKobo) {
    throw new Error('Journal is not balanced: total debits and credits must equal amountKobo');
  }
  if (bucketDeltas.size > 0 && !input.ownerUid) {
    throw new Error('ownerUid is required for wallet-account postings');
  }

  const journalId = stableId(input.idempotencyKey);
  const requestFingerprint = stableId(stableSerialize({
    eventType: input.eventType,
    source: input.source,
    sourceReference: input.sourceReference,
    amountKobo: input.amountKobo,
    currency: input.currency || 'NGN',
    ownerUid: input.ownerUid || null,
    orderId: input.orderId || null,
    metadata: input.metadata || {},
    postings: input.postings,
  }));
  const journalRef = adminDb.collection('walletJournals').doc(journalId);
  const accountIds = [...new Set([...bucketDeltas.values()].map((item) => item.accountId))];
  const accountRefs = accountIds.map((id) => adminDb.collection('walletAccounts').doc(id));

  return adminDb.runTransaction(async (tx) => {
    const existingJournal = await tx.get(journalRef);
    if (existingJournal.exists) {
      const existing = existingJournal.data() || {};
      if (
        existing.requestFingerprint !== requestFingerprint
      ) {
        throw new Error('Idempotency key conflict: key was already used for a different journal');
      }
      return { journalId, alreadyPosted: true };
    }

    // Complete all reads before the first write, as required by Firestore.
    const accountSnapshots = await Promise.all(accountRefs.map((ref) => tx.get(ref)));
    const accounts = new Map<string, Record<string, any>>();
    accountSnapshots.forEach((snap, index) => {
      if (!snap.exists) throw new Error(`Wallet account not found: ${accountIds[index]}`);
      const data = snap.data() as Record<string, any>;
      if (data.status !== 'active') throw new Error('Wallet account is not active');
      if (data.currency !== 'NGN') throw new Error('Wallet account currency mismatch');
      accounts.set(accountIds[index], data);
    });

    for (const item of bucketDeltas.values()) {
      const account = accounts.get(item.accountId)!;
      if (!item.expectedType || account.accountType !== item.expectedType) {
        throw new Error('Wallet account type mismatch');
      }
      if (account.ownerUid !== input.ownerUid) {
        throw new Error('Wallet account owner mismatch');
      }
      const current = account[`${item.bucket}Kobo`] ?? 0;
      if (!Number.isSafeInteger(current) || current < 0) {
        throw new Error('Wallet account has an invalid balance');
      }
      const next = current + item.delta;
      if (!Number.isSafeInteger(next) || next < 0) {
        throw new Error('Insufficient wallet balance');
      }
    }

    const now = FieldValue.serverTimestamp();
    tx.create(journalRef, {
      idempotencyKeyHash: journalId,
      requestFingerprint,
      eventType: input.eventType,
      source: input.source,
      sourceReference: input.sourceReference,
      ownerUid: input.ownerUid || null,
      orderId: input.orderId || null,
      amountKobo: input.amountKobo,
      currency: 'NGN',
      status: 'posted',
      metadata: input.metadata || {},
      createdAt: now,
      postingCount: input.postings.length,
    });

    input.postings.forEach((posting, index) => {
      const postingRef = journalRef.collection('postings').doc(`posting-${String(index + 1).padStart(2, '0')}`);
      tx.create(postingRef, {
        ledgerAccount: posting.ledgerAccount,
        side: posting.side,
        amountKobo: posting.amountKobo,
        walletAccountId: posting.walletAccountId || null,
        walletBucket: posting.walletBucket || null,
        createdAt: now,
      });
    });

    for (const item of bucketDeltas.values()) {
      const accountRef = adminDb.collection('walletAccounts').doc(item.accountId);
      const account = accounts.get(item.accountId)!;
      const field = `${item.bucket}Kobo`;
      tx.update(accountRef, {
        [field]: Number(account[field] || 0) + item.delta,
        updatedAt: now,
      });
    }

    return { journalId, alreadyPosted: false };
  });
}
