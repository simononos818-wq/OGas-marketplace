import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const storageRules = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8');
const escrow = readFileSync(new URL('../lib/escrow.ts', import.meta.url), 'utf8');
const releaseRoute = readFileSync(new URL('../app/api/release-escrow/route.ts', import.meta.url), 'utf8');
const sellerBank = readFileSync(new URL('../app/api/seller-bank/route.ts', import.meta.url), 'utf8');
const orderStatus = readFileSync(new URL('../app/api/order-status/route.ts', import.meta.url), 'utf8');

test('client cannot grant itself admin privileges', () => {
  assert.match(rules, /request\.auth\.token\.get\('admin', false\) == true/);
  assert.match(rules, /hasProtectedUserFields/);
  assert.match(rules, /hasAny\(\['role', 'admin', 'isAdmin', 'permissions', 'gasPoints'\]\)/);
});

test('orders and chat are participant-scoped and server-write-only', () => {
  assert.match(rules, /allow get, list: if isOrderParticipant\(resource\.data\)/);
  assert.match(rules, /allow create, update, delete: if false/);
  assert.match(rules, /allow get, list: if isChatParticipant\(resource\.data\)/);
  assert.match(rules, /allow get, list: if isChatParticipant\(parentChat\(\)\)/);
});

test('door-code documents cannot be enumerated or client-written', () => {
  assert.match(rules, /allow get: if signedIn\(\) && resource\.data\.buyerId == request\.auth\.uid/);
  assert.match(rules, /allow list, create, update, delete: if false/);
});

test('seller bank details are stored outside the public seller profile', () => {
  assert.match(sellerBank, /collection\('sellerPrivate'\)/);
  assert.match(sellerBank, /FieldValue\.delete\(\)/);
  assert.match(rules, /match \/sellerPrivate\/{sellerId}/);
});

test('escrow release requires delivery and blocks disputed/cancelled orders', () => {
  assert.match(escrow, /order\.status !== 'delivered'/);
  assert.match(escrow, /order\.disputeStatus === 'open'/);
  assert.match(releaseRoute, /order\.status !== 'delivered'/);
  assert.match(releaseRoute, /order\.disputeStatus === 'open'/);
  assert.doesNotMatch(releaseRoute, /status: 'completed',[\s\S]{0,80}paySellerFromEscrow/);
});

test('order-status freezes disputed/cancelled orders and audits the actor', () => {
  assert.match(orderStatus, /order\.disputeStatus === 'open'/);
  assert.match(orderStatus, /order\.cancelledAt/);
  assert.match(orderStatus, /statusChangedBy/);
  assert.match(orderStatus, /statusHistory/);
  assert.match(orderStatus, /FieldValue\.arrayUnion/);
});

test('storage allows images only, keeps identity documents private, default-denies the rest', () => {
  assert.match(storageRules, /contentType\.matches\('image\/\(jpeg\|png\|webp\|heic\)'\)/);
  assert.match(storageRules, /match \/identity\/\{uid\}\/\{file=\*\*\}/);
  assert.match(storageRules, /allow read: if false;/);
  assert.doesNotMatch(storageRules, /allow read: if true;\s*\n\s*allow write: if false;/);
});


const walkinSale = readFileSync(new URL('../app/api/walkin-sale/route.ts', import.meta.url), 'utf8');
const publicReceipt = readFileSync(new URL('../app/api/public-receipt/[token]/route.ts', import.meta.url), 'utf8');
const receiptPage = readFileSync(new URL('../app/receipt/walkin/[token]/page.tsx', import.meta.url), 'utf8');
const sellerDashboard = readFileSync(new URL('../app/seller/dashboard/page.tsx', import.meta.url), 'utf8');

test('public walk-in receipts use high-entropy random tokens', () => {
  assert.match(walkinSale, /randomBytes\(32\)\.toString\('base64url'\)/);
  assert.match(walkinSale, /publicReceiptToken/);
  assert.match(walkinSale, /https:\/\/ogaslpgmarketplace\.com\/receipt\/walkin\//);
  assert.doesNotMatch(walkinSale, /req\.nextUrl\.origin/);
});

test('walk-in receipt lookup validates token format and sale eligibility', () => {
  assert.match(publicReceipt, /\/\^wr_\[A-Za-z0-9_-\]\{43\}\$\//);
  assert.match(publicReceipt, /order\.source !== 'walkin'/);
  assert.match(publicReceipt, /order\.walkin !== true/);
  assert.match(publicReceipt, /order\.status !== 'completed'/);
  assert.match(publicReceipt, /order.paymentMethod === 'cash' && order.cashCollected === true/);
  assert.match(publicReceipt, /order.paymentMethod === 'transfer' && order.transferConfirmed === true/);
});

test('public receipt validates positive values and amount arithmetic', () => {
  assert.match(publicReceipt, /pricePerKg <= 0/);
  assert.match(publicReceipt, /totalAmount <= 0/);
  assert.match(publicReceipt, /Math\.abs\(totalAmount - Math\.round\(kgDelivered \* pricePerKg\)\) > 1/);
});

test('public receipt response is private and excludes customer contact details', () => {
  assert.match(publicReceipt, /Cache-Control': 'no-store, max-age=0'/);
  assert.match(publicReceipt, /X-Robots-Tag': 'noindex, nofollow, noarchive'/);
  assert.doesNotMatch(publicReceipt, /buyerPhone|sellerPhone|transactionRef/);
});

test('seller dashboard exposes the receipt returned by the walk-in API', () => {
  assert.match(sellerDashboard, /data\.success && data\.receiptUrl/);
  assert.match(sellerDashboard, /OPEN CUSTOMER RECEIPT/);
  assert.match(sellerDashboard, /COPY RECEIPT LINK/);
});

test('customer receipt page loads only through the public receipt API', () => {
  assert.match(receiptPage, /\/api\/public-receipt\//);
  assert.match(receiptPage, /cache: 'no-store'/);
  assert.doesNotMatch(receiptPage, /from ['"]firebase\/firestore['"]/);
});


const inventoryRoute = readFileSync(new URL('../app/api/seller-inventory/route.ts', import.meta.url), 'utf8');
const cashReleaseRoute = releaseRoute;

test('paid escrow completion deducts weighed seller inventory exactly once in the escrow transaction', () => {
  assert.match(escrow, /tx\.get\(sellerRef\)/);
  assert.match(escrow, /order\.inventoryDeducted !== true/);
  assert.match(escrow, /inventoryDeductedKg: inventoryKg/);
  assert.match(escrow, /kgInStock: nextStock/);
  assert.match(escrow, /escrowStatus: 'releasing'/);
});

test('cash order completion deducts inventory exactly once atomically with completion', () => {
  assert.match(cashReleaseRoute, /adminDb\.runTransaction/);
  assert.match(cashReleaseRoute, /freshOrder\.inventoryDeducted !== true/);
  assert.match(cashReleaseRoute, /status: 'completed'/);
  assert.match(cashReleaseRoute, /inventoryDeducted: true/);
});

test('walk-in sales deduct stock in the same transaction as receipt creation', () => {
  assert.match(walkinSale, /adminDb\.runTransaction/);
  assert.match(walkinSale, /kgInStock: nextStock/);
  assert.match(walkinSale, /inventoryDeducted: true/);
  assert.match(walkinSale, /currentStock \+ 0\.000001 < kg/);
  assert.match(walkinSale, /Insufficient stock/);
  assert.match(walkinSale, /status = \/insufficient stock\/i\.test\(message\) \? 409/);
  assert.match(walkinSale, /publicReceiptToken/);
});

test('seller inventory adjustments are authenticated and transactionally applied as a delta', () => {
  assert.match(inventoryRoute, /requireUser\(req\)/);
  assert.match(inventoryRoute, /adminDb\.runTransaction/);
  assert.match(inventoryRoute, /currentStock \+ stockAdjustmentKg/);
  assert.match(inventoryRoute, /nextStock < 0/);
  assert.match(inventoryRoute, /MIN_PRICE_PER_KG/);
});

test('Seller Studio listens to live seller inventory and preserves unsaved stock adjustments', () => {
  assert.match(sellerDashboard, /onSnapshot\(doc\(db, 'sellers', userId\)/);
  assert.match(sellerDashboard, /if \(!stockDirty\)/);
  assert.match(sellerDashboard, /stockAdjustmentKg: stock - stockBase/);
});

const legacyWalkinApi = readFileSync(new URL('../app/api/walkin/route.ts', import.meta.url), 'utf8');
const walkinButton = readFileSync(new URL('../components/WalkInSaleButton.tsx', import.meta.url), 'utf8');

test('all seller walk-in entry points use the same stock-safe order and receipt transaction', () => {
  assert.ok(walkinButton.includes('fetch("/api/walkin-sale"'));
  assert.ok(walkinButton.includes('fetch("/api/walkin-sale"'));
  assert.ok(walkinButton.includes('fetch("/api/walkin-sale"'));
  assert.match(sellerDashboard, /fetch\('\/api\/walkin-sale'/);
  assert.match(sellerDashboard, /paymentType: walkinPaymentType/);
  assert.match(sellerDashboard, /clientSaleId: walkinClientSaleId/);
  assert.match(legacyWalkinApi, /recordWalkinSale\(forwarded\)/);
});

test('walk-in sale is idempotent and writes inventory, order, receipt and reporting records atomically', () => {
  assert.match(walkinSale, /orders'\)\.doc\(/);
  assert.match(walkinSale, /walkins'\)\.doc\(/);
  assert.match(walkinSale, /tx\.get\(orderRef\)/);
  assert.match(walkinSale, /tx\.get\(walkinRef\)/);
  assert.match(walkinSale, /clientSaleId/);
  assert.match(walkinSale, /tx\.update\(sellerRef, \{ kgInStock: nextStock/);
  assert.match(walkinSale, /tx\.create\(orderRef/);
  assert.match(walkinSale, /tx\.create\(walkinRef/);
  assert.match(walkinSale, /paymentType === 'transfer'/);
});

test('walk-in public receipt supports both cash and confirmed bank transfer', () => {
  assert.match(publicReceipt, /Bank transfer/);
  assert.match(publicReceipt, /transferConfirmed === true/);
});

test('Seller Studio has one walk-in form with confirmed bank-transfer recording', () => {
  assert.doesNotMatch(sellerDashboard, /WalkInSaleButton/);
  assert.match(sellerDashboard, /confirmPaymentReceived: walkinPaymentType === 'transfer' && walkinTransferConfirmed/);
  assert.match(sellerDashboard, /setStock\(data\.kgInStock\)/);
});

test('walk-in API requires an approved verified seller and explicit transfer confirmation', () => {
  assert.match(walkinSale, /sellerVerified\(seller\)/);
  assert.match(walkinSale, /paymentType === 'transfer' && !confirmPaymentReceived/);
  assert.match(walkinSale, /kgInStock: result\.kgInStock/);
});

test('seller stock uses declared registration stock instead of a fabricated default', () => {
  assert.match(sellerDashboard, /sellerData\?\.kgInStock \?\? sellerData\?\.stockKg \?\? 0/);
  assert.match(inventoryRoute, /seller\.kgInStock \?\? seller\.stockKg \?\? 0/);
});


const walletLedger = readFileSync(new URL('../lib/wallet/ledger.ts', import.meta.url), 'utf8');
const walletMoney = readFileSync(new URL('../lib/wallet/money.ts', import.meta.url), 'utf8');
const walletTypes = readFileSync(new URL('../lib/wallet/types.ts', import.meta.url), 'utf8');

test('wallet collections are owner-readable and client-write-denied', () => {
  assert.match(rules, /match \/walletAccounts\/{accountId}/);
  assert.match(rules, /match \/walletJournals\/{journalId}/);
  assert.match(rules, /match \/walletEvents\/{eventKey}/);
  assert.match(rules, /match \/walletWithdrawals\/{withdrawalId}/);
  assert.match(rules, /allow create, update, delete: if false;/);
  assert.match(rules, /allow read, write: if false;/);
});

test('wallet ledger enforces balanced integer-kobo postings and transaction idempotency', () => {
  assert.match(walletLedger, /debits !== credits \|\| debits !== input\.amountKobo/);
  assert.match(walletLedger, /stableId\(input\.idempotencyKey\)/);
  assert.match(walletLedger, /Idempotency key conflict/);
  assert.match(walletLedger, /requestFingerprint/);
  assert.match(walletLedger, /adminDb\.runTransaction/);
  assert.match(walletLedger, /tx\.create\(journalRef/);
  assert.match(walletLedger, /Insufficient wallet balance/);
  assert.match(walletLedger, /Wallet account owner mismatch/);
  assert.match(walletMoney, /Number\.isSafeInteger/);
  assert.match(walletTypes, /'customer' \| 'seller'/);
});

test('buyer and seller wallets are separate account types and balance buckets', () => {
  assert.match(walletTypes, /WalletAccountType = 'customer' \| 'seller'/);
  assert.match(walletTypes, /WalletBucket = 'available' \| 'pending' \| 'reserved'/);
  assert.match(walletLedger, /account\.accountType !== item\.expectedType/);
});


const walletSummaryRoute = readFileSync(new URL('../app/api/wallet/summary/route.ts', import.meta.url), 'utf8');
const walletScreen = readFileSync(new URL('../app/wallet/page.tsx', import.meta.url), 'utf8');

test('wallet preview is authenticated and cannot move money', () => {
  assert.match(walletSummaryRoute, /requireUser\(req\)/);
  assert.match(walletSummaryRoute, /fundingEnabled: false/);
  assert.match(walletSummaryRoute, /spendingEnabled: false/);
  assert.match(walletSummaryRoute, /withdrawalsEnabled: false/);
  assert.match(walletScreen, /Wallet preview — money movement is not enabled/);
  assert.match(walletScreen, /Your existing OGas payment options are unchanged/);
});


test('wallet history is ordered before it is limited, funding stays disabled, and Gas Points are validated', () => {
  assert.match(walletSummaryRoute, /orderBy\('createdAt', 'desc'\)\s*\.limit\(25\)/);
  assert.match(walletSummaryRoute, /Number\.isSafeInteger\(rawGasPoints\)/);
  assert.match(walletScreen, /<button type="button" disabled[^>]*>Add money: coming soon/);
  assert.match(walletScreen, /Gas Points/);
});


test('users cannot award themselves Gas Points through direct profile writes', () => {
  assert.match(rules, /data\.keys\(\)\.hasAny\(\['role', 'admin', 'isAdmin', 'permissions', 'gasPoints'\]\)/);
  assert.match(rules, /\.hasAny\(\['role', 'admin', 'isAdmin', 'permissions', 'gasPoints'\]\)/);
});
