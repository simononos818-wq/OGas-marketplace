# OGas Dual Wallet — Architecture and Delivery Plan

Status: Design baseline (not production-enabled)
Branch: feature/ogas-dual-wallet-foundation
Scope: Buyer wallet + seller earnings wallet for the Next.js 15 / Firebase Admin SDK application.

## 1. Product decision

Both buyers and sellers get a wallet experience. A person who is both a buyer and seller has two logically separate accounts:
- buyer account: customer-funded value usable only for eligible OGas purchases and refunds;
- seller account: seller proceeds earned from completed OGas orders, with pending and available amounts separated.

A seller's bank withdrawal is a payout of cleared merchant proceeds, not a transfer from a buyer's wallet. Buyer funds must never be used to fund seller withdrawals or OGas operating expenses.

Existing Paystack checkout, 5% card / 0% cash commission, delivery confirmation, escrow and manual/pay-on-collection settlement remain unchanged until each integration is tested and explicitly enabled.

## 2. Regulatory / operating gate

A closed-loop product label does not, by itself, establish a Nigerian regulatory exemption. Before accepting stored-value top-ups or advertising a withdrawable wallet, OGas must obtain qualified Nigerian payments-regulatory advice and confirm the operating model with its licensed bank/payment partner. The CBN's 2021 Mobile Money Services framework describes wallet creation/management and e-money issuance as MMO activities and requires MMOs to be licensed. It also addresses safeguarding/outstanding balances and settlement accounts.

Preferred launch architecture: use an appropriately licensed bank/PSP/MMO partner for custody/collection and any stored-value issuance, with OGas providing the marketplace interface and a reconciled sub-ledger under a documented partner arrangement. Do not assume that a Paystack checkout account alone authorizes OGas to issue stored value.

Until this gate is cleared:
- build and test the internal ledger in non-production mode;
- do not accept customer wallet top-ups;
- do not create virtual accounts or represent a displayed balance as redeemable cash;
- do not enable seller wallet withdrawals.

## 3. Accounting model: double-entry journal

Use integer kobo only. Never accept monetary values from the browser as authoritative. Server code derives the amount from the persisted order or verified provider event.

Each financial event creates one immutable journal transaction and balanced postings. The materialized wallet account balance is a fast read model, updated in the same Firestore transaction as journal and posting records.

Suggested collections:

### walletAccounts/{accountId}
- ownerUid
- accountType: customer | seller
- currency: NGN
- availableKobo
- pendingKobo
- reservedKobo
- status: active | frozen | closed
- createdAt / updatedAt

Use deterministic opaque IDs derived from SHA-256 of the UID and account type (for example, customer_{hash} and seller_{hash}). This permits one person to hold both roles without exposing the raw UID in document paths or commingling balances.

### walletJournals/{journalId}
- idempotencyKey (unique logical event key)
- eventType: funding | order_debit | order_release | refund | seller_withdrawal | reversal | adjustment
- source: paystack | partner | order | admin
- sourceReference
- orderId (when relevant)
- status: posted | reversed
- currency: NGN
- amountKobo
- createdAt
- metadata (non-sensitive audit fields)

### walletJournals/{journalId}/postings/{postingId}
- ledgerAccount
- walletAccountId (nullable for control accounts)
- side: debit | credit
- amountKobo
- createdAt

Every journal must balance: total debits = total credits, in the same currency. Postings and journal records are immutable after posting. Corrections are new reversal journals.

### walletEvents/{eventKey}
- provider
- eventType
- providerReference
- processedAt
- journalId
- payloadHash (never store card data or secrets)

Use a deterministic document ID derived from the trusted provider reference/event ID to enforce webhook idempotency.

### walletWithdrawals/{withdrawalId}
- sellerUid
- amountKobo
- feeKobo
- destinationSnapshot (masked account details / recipient identifier only)
- status: requested | processing | paid | failed | reversed
- idempotencyKey
- providerReference
- createdAt / updatedAt

Bank account numbers and recipient secrets remain in sellerPrivate, never in public seller or wallet documents.

## 4. Control accounts and accounting entries

Maintain internal control accounts for:
- settlement cash / partner safeguarded funds (asset);
- customer wallet liabilities;
- order funds held / escrow liability;
- seller payable liabilities;
- OGas commission revenue;
- payment processing fees / charges;
- payout clearing.

Illustrative postings:
- Verified top-up: debit settlement cash; credit customer wallet liability.
- Buyer pays by wallet: debit customer wallet liability; credit order funds held.
- Delivery is confirmed and escrow released: debit order funds held; credit seller payable for the seller net; credit OGas commission revenue for the commission.
- Valid cancellation/refund before release: debit order funds held; credit customer wallet liability.
- Seller withdrawal: debit seller payable; credit payout clearing/settlement cash according to the provider's confirmed payout lifecycle.
- Failed payout: reverse the withdrawal reservation and restore seller available balance exactly once.

The actual bank/partner cash movement must reconcile to the internal control account. A Firestore balance alone is not proof that money is held.

## 5. Transaction invariants

1. All values are integer kobo; reject non-integers, zero/negative values and values outside configured limits.
2. All balance mutations happen server-side with Firebase Admin SDK inside Firestore transactions.
3. Firestore transactions read every document before writing; transaction callbacks contain no external network calls, SMS, email or other side effects.
4. Each mutation has a deterministic idempotency key. Duplicate API requests, webhook retries and repeated callbacks return the original outcome without posting again.
5. No client can create, edit or delete wallet accounts, journals, postings, events or withdrawals.
6. A customer can spend only available customer funds; reserved funds are not spendable.
7. A seller can withdraw only available seller proceeds after delivery/escrow release and dispute checks. Pending seller proceeds are never withdrawable.
8. Order payment and wallet debit are atomic: order state, journal, postings and wallet read model update together.
9. Refunds are permitted only from a valid order state and can be posted once. A refund after seller settlement requires a separate recovery/adjustment process, not a negative customer balance.
10. Seller and buyer accounts are separate even when they share one Firebase UID.
11. Existing card, cash, split-payment and Gas Points flows are not silently converted to wallet flows.
12. Do not put PII, full bank details, card data, provider secrets or raw webhook payloads in client-readable wallet records.

## 6. Integration points in the current codebase

Current inspected files on feature/secure-walkin-receipts:
- lib/firebase-admin.ts: Admin SDK / Firestore entry point.
- lib/require-user.ts: bearer Firebase ID-token verification.
- app/api/create-order/route.ts: creates persisted orders and locks commission policy (5% card / 0% cash).
- app/api/checkout/route.ts: initializes Paystack checkout.
- app/api/verify-payment/route.ts: verifies Paystack payments and marks orders paid/escrow-held.
- lib/escrow.ts: releases seller proceeds after delivery confirmation; current policy records pay-on-collection and does not auto-transfer.
- app/api/release-escrow/route.ts: buyer/seller delivery confirmation and escrow release.
- app/api/seller-bank/route.ts: stores private seller bank details in sellerPrivate.
- firestore.rules: default-deny model; wallet collections must be explicitly owner-readable and client-write-denied.

Important integration finding: current paySellerFromEscrow first claims an order, then separately updates the order and seller aggregate fields. Wallet ledger integration must not add an independent, non-atomic balance update to this path. Refactor the release accounting into one idempotent server-side transaction before crediting seller available proceeds. External SMS/chat notifications must happen after commit.

## 7. API surface (proposed)

- GET /api/wallet/summary — authenticated owner; returns account type and safe balance summary.
- GET /api/wallet/transactions — authenticated owner; paginated, owner-scoped journal view.
- POST /api/wallet/fund — creates a funding intent with provider; does not credit a wallet.
- POST /api/webhooks/wallet/{provider} — verifies provider signature, fetches/validates authoritative transaction state, then posts one funding journal.
- POST /api/orders/pay-with-wallet — derives order amount server-side; atomically reserves/debits customer account and marks order paid/held.
- POST /api/wallet/withdrawals — seller-only; reserves cleared proceeds and creates payout request; no arbitrary destination.
- POST /api/webhooks/payout/{provider} — confirms payout and posts completion or one-time reversal.

The funding and payout routes are provider adapters, not generic client-trusted credit/debit endpoints.

## 8. Delivery sequence

### Phase 0 — design and compliance gate
- Confirm partner/custody model, CBN classification, KYC/AML obligations, safeguarding, refund/dispute responsibilities and permitted seller payout flow.
- Confirm actual payment provider product and webhook signature scheme.
- Define reconciliation owner and exception process.

### Phase 1 — ledger foundation (no live money)
- Add wallet domain types and integer-kobo validation.
- Add double-entry journal posting service with transaction-level idempotency.
- Add read-only owner APIs and Firestore rules.
- Add emulator/unit tests for balance, journal balance, ownership and idempotency.

### Phase 2 — buyer checkout (feature-flagged)
- Add provider funding intent + verified webhook only after Phase 0.
- Add wallet checkout with atomic order debit and escrow hold.
- Keep Paystack card checkout unchanged as fallback.
- Add exact refund path for eligible cancelled/undelivered orders.

### Phase 3 — seller earnings and withdrawals
- Integrate escrow release with seller pending -> available accounting.
- Add seller statements and payout requests to verified, locked bank details.
- Keep auto-payout off until payout lifecycle and reconciliation tests pass.

### Phase 4 — controlled rollout
- Internal/staff testing, then small pilot.
- Reconcile every day against partner settlement and payout reports.
- Monitor duplicate events, unmatched deposits, failed payouts, reversals and ledger drift.
- Roll out gradually; preserve a kill switch that disables new wallet spending/funding without blocking existing Paystack orders.

## 9. Required tests before production

- Duplicate funding webhook does not double-credit.
- Wrong signature, wrong currency, wrong amount, failed/reversed provider transaction never credits.
- Same UID buyer/seller accounts remain isolated.
- Two simultaneous checkouts cannot overspend one customer balance.
- Double-tap checkout creates one order debit and one paid order.
- Wallet payment amount is derived from stored order, not request body.
- Delivery release credits seller available proceeds once.
- Dispute/cancellation blocks seller release and withdrawal.
- Refund is idempotent and cannot exceed original wallet-funded amount.
- Failed withdrawal restores seller available funds once; duplicate payout webhook does not restore twice.
- Client SDK writes to every wallet collection are denied.
- Journal debits and credits balance for every event.
- Existing Paystack, cash, split and Gas Points regression tests still pass.
- Reconciliation detects and reports a mismatch between partner cash and internal liabilities.

## 10. Production safety

No changes to production Firestore data, live Paystack routes, settlement settings, or deployment configuration are authorized by this design document. Wallet funding, spending and withdrawal must remain disabled until implementation, tests, partner/legal review and explicit production approval are complete.
