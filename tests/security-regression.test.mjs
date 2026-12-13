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


const firestoreRules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const verifyPayment = readFileSync(new URL('../app/api/verify-payment/route.ts', import.meta.url), 'utf8');
const paymentWebhook = readFileSync(new URL('../app/api/webhook/route.ts', import.meta.url), 'utf8');
const expireOrders = readFileSync(new URL('../app/api/expire-orders/route.ts', import.meta.url), 'utf8');
const backendFunctions = readFileSync(new URL('../functions-backend/index.js', import.meta.url), 'utf8');

test('Gas Points and check-in fields are server-controlled in Firestore rules', () => {
  for (const field of ['gasPoints', 'checkInStreak', 'lastCheckIn', 'promoKg']) {
    assert.match(firestoreRules, new RegExp(field));
  }
  assert.match(firestoreRules, /'referredBy'/);
});

test('manual payment verification binds Paystack reference and order metadata', () => {
  assert.match(verifyPayment, /verifiedReference !== reference/);
  assert.match(verifyPayment, /storedReference && storedReference !== reference/);
  assert.match(verifyPayment, /metaOrderId !== resolvedOrderId/);
  assert.match(verifyPayment, /paidKobo !== expectedKobo/);
});

test('Paystack webhook binds event, verified transaction and stored order reference', () => {
  assert.match(paymentWebhook, /verifiedReference !== String\(reference\)/);
  assert.match(paymentWebhook, /verifiedOrderId !== resolvedOrderId/);
  assert.match(paymentWebhook, /order\.paystackRef !== reference/);
  assert.match(paymentWebhook, /Number\(paidKobo\) !== expectedKobo/);
});

test('lazy order expiry checks ownership and uses a Firestore transaction', () => {
  assert.match(expireOrders, /order\.buyerId !== user\.uid && order\.sellerId !== user\.uid/);
  assert.match(expireOrders, /adminDb\.runTransaction/);
  assert.match(expireOrders, /order\.paymentStatus !== 'pending'/);
});

test('referral claim and both reward credits are inside one transaction', () => {
  const referralStart = backendFunctions.indexOf('exports.onReferralFirstOrder = onDocumentUpdated(');
  const referralEnd = backendFunctions.indexOf('// ===== GAS CREDIT:', referralStart);
  const referralBlock = backendFunctions.slice(referralStart, referralEnd);
  assert.match(referralBlock, /db\.runTransaction/);
  assert.match(referralBlock, /claimSnap\.data\(\)\?\.paid === true/);
  assert.match(referralBlock, /referral_buyer/);
  assert.match(referralBlock, /wallet_bonus|referral_bonus/);
});
