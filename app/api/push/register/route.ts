import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  try {
    const bearer = req.headers.get('authorization') || '';
    if (!bearer.startsWith('Bearer ')) return NextResponse.json({error:'Sign in required'}, {status:401});
    const user = await adminAuth.verifyIdToken(bearer.slice(7));
    const { token, marketing } = await req.json();
    if (typeof token !== 'string' || token.length < 30 || token.length > 4096 || typeof marketing !== 'boolean')
      return NextResponse.json({error:'Invalid registration'}, {status:400});
    const id = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
    await adminDb.collection('pushDevices').doc(id).set({uid:user.uid, token, marketing, updatedAt:new Date()});
    return NextResponse.json({ok:true});
  } catch { return NextResponse.json({error:'Registration failed'}, {status:401}); }
}
