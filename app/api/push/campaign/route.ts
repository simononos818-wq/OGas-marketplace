import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { getMessaging } from 'firebase-admin/messaging';
export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  try {
    const bearer = req.headers.get('authorization') || '';
    if (!bearer.startsWith('Bearer ')) return NextResponse.json({error:'Sign in required'}, {status:401});
    const user = await adminAuth.verifyIdToken(bearer.slice(7));
    if (!(user.admin === true || (user.email_verified && user.email === 'simononos818@gmail.com')))
      return NextResponse.json({error:'Admins only'}, {status:403});
    const {title, body, test, confirm} = await req.json();
    if (typeof title !== 'string' || !title.trim() || title.length > 100 || typeof body !== 'string' || !body.trim() || body.length > 500 || typeof test !== 'boolean' || (!test && confirm !== 'SEND'))
      return NextResponse.json({error:'Invalid campaign or missing confirmation'}, {status:400});
    // Small pilot: fail closed rather than silently truncating a larger audience.
    let q = adminDb.collection('pushDevices').where('marketing','==',true);
    if (test) q = q.where('uid','==',user.uid);
    const snap = await q.limit(501).get();
    if (snap.size > 500) return NextResponse.json({error:'Audience exceeds pilot limit'}, {status:400});
    if (snap.empty) return NextResponse.json({error:'No opted-in devices'}, {status:400});
    const tokens = snap.docs.map(d => d.data().token as string);
    const campaign = adminDb.collection('pushCampaigns').doc();
    await campaign.set({title, body, test, createdBy:user.uid, createdAt:new Date(), status:'sending', devices:tokens.length});
    try {
      const result = await getMessaging().sendEachForMulticast({
        tokens, notification:{title, body}, data:{type:'campaign', campaignId:campaign.id, url:'/'},
        webpush:{fcmOptions:{link:'https://ogaslpgmarketplace.com/'}}
      });
      await campaign.update({status:'completed', success:result.successCount, failed:result.failureCount});
      return NextResponse.json({ok:true, success:result.successCount, failed:result.failureCount});
    } catch (e) {
      await campaign.update({status:'failed'}); throw e;
    }
  } catch { return NextResponse.json({error:'Campaign failed; check campaign log before retrying'}, {status:500}); }
}
