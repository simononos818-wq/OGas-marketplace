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

test('walk-in sales are restricted to verified, approved sellers', () => {
  assert.match(walkinSale, /import \{ sellerVerified \} from ['"]\.\.\/\.\.\/\.\.\/lib\/fields['"]/);
  assert.match(walkinSale, /seller\.isApproved === false \|\| !sellerVerified\(seller\)/);
  assert.match(walkinSale, /This store cannot record sales yet/);
});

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

const sellerApproval = readFileSync(new URL('../lib/fields.ts', import.meta.url), 'utf8');
const sellerBadges = readFileSync(new URL('../lib/seller-badges.ts', import.meta.url), 'utf8');
const requireUser = readFileSync(new URL('../lib/require-user.ts', import.meta.url), 'utf8');
const adminSellerRoute = readFileSync(new URL('../app/api/admin/sellers/route.ts', import.meta.url), 'utf8');
const adminSellerPage = readFileSync(new URL('../app/admin/sellers/page.tsx', import.meta.url), 'utf8');
const createOrder = readFileSync(new URL('../app/api/create-order/route.ts', import.meta.url), 'utf8');
const sellerSettings = readFileSync(new URL('../app/api/seller-settings/route.ts', import.meta.url), 'utf8');
const legacyWalkin = readFileSync(new URL('../app/api/walkin/route.ts', import.meta.url), 'utf8');
const authContext = readFileSync(new URL('../app/context/AuthContext.tsx', import.meta.url), 'utf8');
const phoneAuth = readFileSync(new URL('../components/PhoneAuthForm.tsx', import.meta.url), 'utf8');

test('seller approval requires explicit approval and approved status', () => {
  assert.match(sellerApproval, /data\.isApproved === true/);
  assert.match(sellerApproval, /data\.sellerStatus === 'approved' \|\| data\.status === 'approved'/);
  assert.match(sellerBadges, /return sellerVerified\(data\)/);
});

test('admin seller actions require verified token identity and commit seller/user state atomically', () => {
  assert.match(requireUser, /emailVerified: decoded\.email_verified === true/);
  assert.match(requireUser, /admin: decoded\.admin === true/);
  assert.match(adminSellerRoute, /actor\.admin === true/);
  assert.match(adminSellerRoute, /actor\.emailVerified === true/);
  assert.match(adminSellerRoute, /adminDb\.runTransaction/);
  assert.doesNotMatch(adminSellerRoute, /users.*role === 'admin'/);
});

test('admin seller UI cannot directly write approval fields', () => {
  assert.match(adminSellerPage, /fetch\('\/api\/admin\/sellers'/);
  assert.doesNotMatch(adminSellerPage, /updateDoc/);
});

test('order and seller actions reject sellers without canonical approval', () => {
  assert.match(createOrder, /!sellerVerified\(seller\)/);
  assert.match(sellerSettings, /!sellerVerified\(snap\.data\(\)\)/);
  assert.match(legacyWalkin, /!sellerVerified\(sellerData\)/);
});

test('phone authentication and seller registration do not assign roles from the browser', () => {
  assert.doesNotMatch(authContext, /\n\s*role,\n/);
  assert.doesNotMatch(phoneAuth, /\n\s*role,\n/);
  assert.doesNotMatch(phoneAuth, /const role =/);
});
