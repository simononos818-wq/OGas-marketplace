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
  assert.ok(cashCollected.includes('adminDb.runTransaction'));
  assert.ok(cashCollected.includes('order.sellerId !== user.uid'));
  assert.ok(cashCollected.includes("order.status !== 'delivered'"));
  assert.ok(cashCollected.includes('cashCollectedAmount: amount'));
  assert.ok(cashCollected.includes('cashCollectedBy: user.uid'));
  assert.ok(cashCollected.includes('cashCollectionHistory: FieldValue.arrayUnion'));
});

test('delivery weight is finite, bounded and written with a transactional status audit', () => {
  assert.ok(orderStatus.includes('Number.isFinite(kg)'));
  assert.ok(orderStatus.includes('Number(kg) > 100'));
  assert.ok(orderStatus.includes('adminDb.runTransaction'));
  assert.ok(orderStatus.includes('statusHistory: FieldValue.arrayUnion'));
  assert.ok(orderStatus.includes('weight_conflict'));
});

test('cash and split orders cannot complete before the cash balance is recorded', () => {
  assert.ok(releaseRoute.includes('current.cashCollected !== true'));
  assert.ok(releaseRoute.includes('Number(order.cashBalance) > 0 && order.cashCollected !== true'));
  assert.ok(releaseRoute.includes('Automatic completion time is missing or invalid'));
  assert.ok(releaseRoute.includes('statusHistory: FieldValue.arrayUnion'));
});

test('escrow release atomically updates the order, seller ledger and order secret', () => {
  assert.ok(escrow.includes('adminDb.runTransaction'));
  assert.ok(escrow.includes("escrowStatus: 'released'"));
  assert.ok(escrow.includes('pendingPayout: FieldValue.increment(sellerEarnings)'));
  assert.ok(escrow.includes('tx.set(secretRef'));
  assert.ok(escrow.includes('statusHistory: FieldValue.arrayUnion'));
  assert.ok(!escrow.includes("escrowStatus: 'releasing'"));
});

test('failed delivery update leaves the weigh modal open and cash-only orders have a collection step', () => {
  assert.ok(sellerDashboardPage.includes('return true;'));
  assert.ok(sellerDashboardPage.includes('return false;'));
  assert.ok(sellerDashboardPage.includes("const updated = await updateOrderStatus(weighOrder.id, 'delivered', weighKg);"));
  assert.ok(sellerDashboardPage.includes('if (updated) setWeighOrder(null);'));
  assert.ok(sellerDashboardPage.includes("order.paymentMethod === 'cash' || order.escrowStatus === 'cod'"));
  assert.ok(sellerDashboardPage.includes('Confirm cash received'));
});

test('marketplace orders are distinguishable from independent walk-in sales', () => {
  assert.ok(createOrderRoute.includes("source: 'marketplace'"));
  assert.ok(walkinSale.includes("source: 'walkin'"));
});

test('Paystack checkout derives price server-side and stores a canonical NGN payment intent', () => {
  assert.ok(checkout.includes('randomBytes(8)'));
  assert.ok(checkout.includes('amountKobo,'));
  assert.ok(checkout.includes("currency: 'NGN'"));
  assert.ok(checkout.includes('payment: {'));
  assert.ok(checkout.includes('orderBuyerId(current) !== user.uid'));
  assert.ok(!checkout.includes('body.amount'));
  assert.ok(!checkout.includes('sellerId || order.sellerId'));
});

test('Paystack webhook authenticates raw body and matches exact stored reference, NGN and kobo', () => {
  assert.ok(webhook.includes("createHmac('sha512'"));
  assert.ok(webhook.includes('timingSafeEqual'));
  assert.ok(webhook.includes("where('payment.reference', '==', reference)"));
  assert.ok(webhook.includes('payment.reference !== reference'));
  assert.ok(webhook.includes("payment.currency !== 'NGN'"));
  assert.ok(webhook.includes('Number(payment.amount) !== expected'));
  assert.ok(webhook.includes('adminDb.runTransaction'));
  assert.ok(webhook.includes("paymentStatus: 'paid'"));
  assert.ok(!webhook.includes('250000'));
});

test('browser payment verification is buyer-only and cannot mutate payment state', () => {
  assert.ok(verifyPayment.includes('Only the buyer can check this payment'));
  assert.ok(verifyPayment.includes('callbackReference !== storedReference'));
  assert.ok(verifyPayment.includes("payment.currency !== 'NGN'"));
  assert.ok(verifyPayment.includes('Number(payment.amount) !== expectedKobo'));
  assert.ok(verifyPayment.includes('read-only'));
  assert.ok(!verifyPayment.includes('orderRef.update'));
  assert.ok(!verifyPayment.includes('orderRef.set'));
});
