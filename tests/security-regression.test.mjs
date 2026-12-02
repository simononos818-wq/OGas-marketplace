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
  assert.match(rules, /hasAny\(\['role', 'admin', 'isAdmin', 'permissions'\]\)/);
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
  assert.match(publicReceipt, /order\.cashCollected !== true/);
  assert.match(publicReceipt, /order\.paymentMethod !== 'cash'/);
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


const cashCollected = readFileSync(new URL('../app/api/cash-collected/route.ts', import.meta.url), 'utf8');
const createOrderRoute = readFileSync(new URL('../app/api/create-order/route.ts', import.meta.url), 'utf8');
const sellerDashboardPage = readFileSync(new URL('../app/seller/dashboard/page.tsx', import.meta.url), 'utf8');
const checkout = readFileSync(new URL('../app/api/checkout/route.ts', import.meta.url), 'utf8');
const webhook = readFileSync(new URL('../app/api/webhook/route.ts', import.meta.url), 'utf8');
const verifyPayment = readFileSync(new URL('../app/api/verify-payment/route.ts', import.meta.url), 'utf8');

test('cash collection is seller-owned, delivered-only, atomic and actor-audited', () => {
  assert.match(cashCollected, /adminDb\\.runTransaction/);
  assert.match(cashCollected, /order\\.sellerId !== user\\.uid/);
  assert.match(cashCollected, /order\\.status !== 'delivered'/);
  assert.match(cashCollected, /cashCollectedAmount: amount/);
  assert.match(cashCollected, /cashCollectedBy: user\\.uid/);
  assert.match(cashCollected, /cashCollectionHistory: FieldValue\\.arrayUnion/);
});

test('delivery weight is finite, bounded and written with a transactional status audit', () => {
  assert.match(orderStatus, /Number\\.isFinite\\(kg\\)/);
  assert.match(orderStatus, /Number\\(kg\\) > 100/);
  assert.match(orderStatus, /adminDb\\.runTransaction/);
  assert.match(orderStatus, /statusHistory: FieldValue\\.arrayUnion/);
  assert.match(orderStatus, /weight_conflict/);
});

test('cash and split orders cannot complete before the cash balance is recorded', () => {
  assert.match(releaseRoute, /current\\.cashCollected !== true/);
  assert.match(releaseRoute, /Number\\(order\\.cashBalance\\) > 0 && order\\.cashCollected !== true/);
  assert.match(releaseRoute, /Automatic completion time is missing or invalid/);
  assert.match(releaseRoute, /statusHistory: FieldValue\\.arrayUnion/);
});

test('escrow release atomically updates the order, seller ledger and order secret', () => {
  assert.match(escrow, /adminDb\\.runTransaction/);
  assert.match(escrow, /escrowStatus: 'released'/);
  assert.match(escrow, /pendingPayout: FieldValue\\.increment\\(sellerEarnings\\)/);
  assert.match(escrow, /tx\\.set\\(secretRef/);
  assert.match(escrow, /statusHistory: FieldValue\\.arrayUnion/);
  assert.doesNotMatch(escrow, /tx\\.update\\(orderRef, \\{\\s*escrowStatus: 'releasing'/);
});

test('failed delivery update leaves the weigh modal open and cash-only orders have a collection step', () => {
  assert.match(sellerDashboardPage, /return true;[\\s\\S]*return false;/);
  assert.match(sellerDashboardPage, /const updated = await updateOrderStatus\\(weighOrder\\.id, 'delivered', weighKg\\);\\s*if \\(updated\\) setWeighOrder\\(null\\);/);
  assert.match(sellerDashboardPage, /order\\.paymentMethod === 'cash' \\|\\| order\\.escrowStatus === 'cod'/);
  assert.match(sellerDashboardPage, /Confirm cash received/);
});

test('marketplace orders are distinguishable from independent walk-in sales', () => {
  assert.match(createOrderRoute, /source: 'marketplace'/);
  assert.match(walkinSale, /source: 'walkin'/);
});

test('Paystack checkout derives price server-side and stores a canonical NGN payment intent', () => {
  assert.match(checkout, /randomBytes\\(8\\)/);
  assert.match(checkout, /amountKobo,/);
  assert.match(checkout, /currency: 'NGN'/);
  assert.match(checkout, /payment:\\s*\\{/);
  assert.match(checkout, /orderBuyerId\\(current\\) !== user\\.uid/);
  assert.doesNotMatch(checkout, /body\\.amount|amount != null/);
  assert.doesNotMatch(checkout, /sellerId \\|\\| order\\.sellerId/);
});

test('Paystack webhook authenticates raw body and matches exact stored reference, NGN and kobo', () => {
  assert.match(webhook, /createHmac\\('sha512'/);
  assert.match(webhook, /timingSafeEqual/);
  assert.match(webhook, /where\\('payment\\.reference', '==', reference\\)/);
  assert.match(webhook, /payment\\.reference !== reference/);
  assert.match(webhook, /payment\\.currency !== 'NGN'/);
  assert.match(webhook, /Number\\(payment\\.amount\\) !== expected/);
  assert.match(webhook, /adminDb\\.runTransaction/);
  assert.match(webhook, /paymentStatus: 'paid'/);
  assert.doesNotMatch(webhook, /250000|expectedKobo - 100|cardFeeKobo = Math\\.max/);
});

test('browser payment verification is buyer-only and cannot mutate payment state', () => {
  assert.match(verifyPayment, /Only the buyer can check this payment/);
  assert.match(verifyPayment, /callbackReference !== storedReference/);
  assert.match(verifyPayment, /payment\\.currency !== 'NGN'/);
  assert.match(verifyPayment, /Number\\(payment\\.amount\\) !== expectedKobo/);
  assert.match(verifyPayment, /read-only/);
  assert.doesNotMatch(verifyPayment, /orderRef\\.update|orderRef\\.set/);
});
