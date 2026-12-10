import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const registrationPage = read('app/seller/register/page.tsx');
const registrationRoute = read('app/api/seller/register/route.ts');
const authContext = read('app/context/AuthContext.tsx');
const adminPage = read('app/admin/sellers/page.tsx');
const reviewRoute = read('app/api/admin/sellers/review/route.ts');
const adminGuard = read('lib/require-admin.ts');
const fields = read('lib/fields.ts');
const badges = read('lib/seller-badges.ts');
const notifyRoute = read('app/api/admin/notify-sellers/route.ts');

test('seller registration submits through the trusted server route, not direct role writes', () => {
  assert.match(registrationPage, /fetch\('\/api\/seller\/register'/);
  assert.match(registrationPage, /Authorization: `Bearer \\${token}`/);
  assert.doesNotMatch(registrationPage, /setDoc\(doc\(db, 'sellers'/);
  assert.doesNotMatch(registrationPage, /setDoc\([\s\S]{0,100}doc\(db, 'users'/);
});

test('seller registration endpoint owns pending state and commits seller/profile together', () => {
  assert.match(registrationRoute, /requireUser\(req\)/);
  assert.match(registrationRoute, /isApproved: false/);
  assert.match(registrationRoute, /sellerStatus: 'pending'/);
  assert.match(registrationRoute, /isActive: false/);
  assert.match(registrationRoute, /batch\.set\(sellerRef/);
  assert.match(registrationRoute, /batch\.set\(userRef/);
  assert.match(registrationRoute, /await batch\.commit\(\)/);
  assert.match(registrationRoute, /validPhotoUrl/);
  assert.match(registrationRoute, /existingSeller\.isApproved === true/);
});

test('client authentication never assigns protected roles and listens for server role changes', () => {
  assert.match(authContext, /onSnapshot\(/);
  assert.match(authContext, /Role is a protected field/);
  assert.doesNotMatch(authContext, /\n\s*role,\s*\n\s*updatedAt:/);
});

test('admin review requires a trusted verified identity and performs an atomic batch', () => {
  assert.match(adminGuard, /adminAuth\.verifyIdToken\(token\)/);
  assert.match(adminGuard, /decoded\.email_verified === true/);
  assert.match(adminGuard, /decoded\.admin === true/);
  assert.match(reviewRoute, /requireAdmin\(req\)/);
  assert.match(reviewRoute, /batch\.set\(sellerRef/);
  assert.match(reviewRoute, /batch\.set\(userRef/);
  assert.match(reviewRoute, /sellerReviewAudit/);
  assert.match(reviewRoute, /await batch\.commit\(\)/);
});

test('admin UI uses the server review endpoint rather than client Firestore writes', () => {
  assert.match(adminPage, /\/api\/admin\/sellers\/review/);
  assert.doesNotMatch(adminPage, /updateDoc\(doc\(db, 'sellers'/);
  assert.doesNotMatch(adminPage, /updateDoc\(doc\(db, 'users'/);
  assert.match(adminPage, /const \[snap, usersSnap\] = await Promise\.all/);
});

test('seller approval requires explicit approval and rejection always wins', () => {
  assert.match(fields, /data\.isApproved !== true/);
  assert.match(fields, /data\.sellerStatus === 'rejected' \|\| data\.status === 'rejected'/);
  assert.match(badges, /return sellerVerified\(data\)/);
});

test('seller broadcast endpoint uses the same trusted admin guard', () => {
  assert.match(notifyRoute, /requireAdmin\(req\)/);
  assert.doesNotMatch(notifyRoute, /users\/\{uid\}\.role|ADMIN_EMAILS/);
});
