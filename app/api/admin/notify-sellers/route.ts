import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireAdmin } from '@/lib/require-admin';
import { sendSms } from '@/lib/sms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_MESSAGE =
  'OGas: Good news! Your store registration is almost done. Open the OGas app, complete your setup and start receiving gas orders today. Need help? Call/WhatsApp 0915 909 0953.';

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Verified OGas admin access is required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const target = (body.target as string) || 'pending';
    const message = (body.message as string)?.trim() || DEFAULT_MESSAGE;
    if (message.length > 450) {
      return NextResponse.json({ success: false, message: 'Message too long (max 450 chars)' }, { status: 400 });
    }

    const sellersSnap = await adminDb.collection('sellers').get();

    const recipients: { id: string; phone: string; name: string }[] = [];
    let noPhone = 0;
    for (const d of sellersSnap.docs) {
      const s = d.data();
      const rejected = s.sellerStatus === 'rejected' || s.status === 'rejected';
      const approved = s.isApproved === true && !rejected;
      let hasBank = s.gates?.bankLinked === true;
      if (target === 'no_bank' && approved && !hasBank) {
        try {
          const privateSnap = await adminDb.collection('sellerPrivate').doc(d.id).get();
          const bank = privateSnap.data() || {};
          hasBank = Boolean(bank.accountNumber && bank.bankCode);
        } catch { /* treat unavailable private profile as not linked */ }
      }

      // pending: not approved and not rejected
      // no_bank: approved but payout account missing
      const include =
        target === 'all'
          ? !rejected
          : target === 'no_bank'
            ? approved && !hasBank
            : !approved && !rejected;
      if (!include) continue;

      // Phone: prefer seller doc, fall back to the user doc
      let phone = String(s.phone || s.ownerPhone || '').trim();
      if (!phone) {
        try {
          const uSnap = await adminDb.collection('users').doc(d.id).get();
          phone = String(uSnap.data()?.phone || '').trim();
        } catch { /* ignore */ }
      }
      if (!phone) { noPhone++; continue; }
      recipients.push({ id: d.id, phone, name: s.businessName || 'Store' });
    }

    let sent = 0;
    let failed = 0;
    for (const r of recipients) {
      const res = await sendSms(r.phone, message);
      if (res.sent) sent++; else failed++;

      // In-app notification too, so the message lives inside OGas
      try {
        await adminDb.collection('notifications').add({
          userId: r.id,
          title: 'Complete your OGas store setup',
          body: message,
          type: 'admin_broadcast',
          read: false,
          createdAt: new Date(),
        });
      } catch { /* non-fatal */ }

      // Be gentle with the SMS provider
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    return NextResponse.json({
      success: true,
      target,
      targeted: recipients.length,
      sent,
      failed,
      noPhone,
    });
  } catch (error) {
    console.error('notify-sellers error:', error);
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 });
  }
}
