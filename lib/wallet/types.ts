export type WalletAccountType = 'customer' | 'seller';
export type WalletBucket = 'available' | 'pending' | 'reserved';
export type JournalSide = 'debit' | 'credit';

export type WalletEventType =
  | 'funding'
  | 'order_debit'
  | 'order_release'
  | 'refund'
  | 'seller_withdrawal'
  | 'reversal'
  | 'adjustment';

export interface WalletPostingInput {
  ledgerAccount: string;
  side: JournalSide;
  amountKobo: number;
  walletAccountId?: string;
  walletBucket?: WalletBucket;
  expectedAccountType?: WalletAccountType;
}

export interface PostWalletJournalInput {
  idempotencyKey: string;
  eventType: WalletEventType;
  source: 'partner' | 'paystack' | 'order' | 'admin';
  sourceReference: string;
  amountKobo: number;
  currency?: 'NGN';
  ownerUid?: string;
  orderId?: string;
  metadata?: Record<string, string | number | boolean | null>;
  postings: WalletPostingInput[];
}

export interface PostWalletJournalResult {
  journalId: string;
  alreadyPosted: boolean;
}
