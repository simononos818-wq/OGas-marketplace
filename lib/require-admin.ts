import { NextRequest } from 'next/server';
import { adminAuth } from './firebase-admin';

const ADMIN_EMAILS = new Set(['simononos818@gmail.com']);

export type AdminIdentity = { uid: string; email?: string };

export async function requireAdmin(req: NextRequest): Promise<AdminIdentity | null> {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;

  try {
    // Admin actions require a Firebase Admin-verified ID token. Do not use the
    // Identity Toolkit fallback here: it does not provide trusted custom claims.
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const trustedClaim = decoded.admin === true;
    const verifiedAllowlistedEmail =
      decoded.email_verified === true && ADMIN_EMAILS.has(email);

    if (!trustedClaim && !verifiedAllowlistedEmail) return null;
    return { uid: decoded.uid, email: decoded.email || undefined };
  } catch {
    return null;
  }
}
