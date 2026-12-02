'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { getDirectoryBusiness } from '@/lib/business-directory';

const NAVY = '#16305e';
const TEAL = '#12a5b0';

export default function ClaimBusinessPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const business = getDirectoryBusiness(String(params.slug || ''));
  const [uid, setUid] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState('Owner');
  const [proofNotes, setProofNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user?.uid || null)), []);

  if (!business) return <main className="min-h-dvh p-6 text-center"><p className="font-bold">Business listing not found.</p><Link href="/gas-sellers" className="text-teal-700 underline">Back to discovery</Link></main>;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!auth.currentUser) {
      router.push('/login?next=' + encodeURIComponent('/claim-business/' + business.slug));
      return;
    }
    setBusy(true); setError('');
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/business-claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ slug: business.slug, contactName, phone, relationship, proofNotes }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not submit your claim. Please try again.');
      setSent(true);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not submit your claim.'); }
    finally { setBusy(false); }
  };

  return (
    <main className="min-h-dvh bg-[#f4f6f8] px-4 py-5" style={{ maxWidth: 520, margin: '0 auto' }}>
      <Link href="/gas-sellers" className="inline-flex items-center gap-2 text-xs font-bold mb-5" style={{ color: NAVY }}><ArrowLeft size={15} /> Back to discovery</Link>
      <div className="bg-white rounded-2xl p-5" style={{ boxShadow: '0 2px 12px rgba(20,30,50,.07)' }}>
        <div className="w-11 h-11 rounded-xl flex items-center justify-center mb-3" style={{ background: '#e6f7f8' }}><ShieldCheck size={21} color={TEAL} /></div>
        <p className="text-[10px] font-extrabold tracking-wider" style={{ color: TEAL }}>OGAS BUSINESS CLAIM</p>
        <h1 className="text-xl font-black mt-1" style={{ color: NAVY }}>Claim {business.name}</h1>
        <p className="text-xs leading-relaxed mt-2 text-slate-500">{business.address}</p>
        {sent ? (
          <div className="mt-5 rounded-xl p-4" style={{ background: '#eaf8ef' }}>
            <CheckCircle2 size={22} color="#16834a" />
            <p className="font-extrabold mt-2 text-sm text-green-800">Claim request submitted</p>
            <p className="text-xs mt-1 text-green-800">OGas will review your details and contact you. This does not activate the business or permit orders yet.</p>
            <Link href="/gas-sellers" className="inline-block mt-4 text-xs font-bold underline text-green-800">Return to gas discovery</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            {!uid && <p className="text-[11px] rounded-lg p-3 bg-slate-50 text-slate-600">Sign in is required to submit a claim. Your details will be attached to your OGas account.</p>}
            <label className="block text-xs font-bold text-slate-700">Your full name<input required value={contactName} onChange={(e) => setContactName(e.target.value)} className="mt-1 w-full rounded-xl border p-3 text-sm font-normal" /></label>
            <label className="block text-xs font-bold text-slate-700">Phone number<input required value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-xl border p-3 text-sm font-normal" /></label>
            <label className="block text-xs font-bold text-slate-700">Your relationship to this business<select value={relationship} onChange={(e) => setRelationship(e.target.value)} className="mt-1 w-full rounded-xl border p-3 text-sm font-normal"><option>Owner</option><option>Director</option><option>Manager</option><option>Authorised representative</option></select></label>
            <label className="block text-xs font-bold text-slate-700">How can we verify you are authorised? <span className="font-normal text-slate-400">(Do not enter passwords or PINs)</span><textarea required minLength={10} value={proofNotes} onChange={(e) => setProofNotes(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border p-3 text-sm font-normal" placeholder="For example, company role, business email, CAC details or documents you can provide during review." /></label>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl py-3 text-sm font-extrabold text-white disabled:opacity-60" style={{ background: NAVY }}>{busy ? 'Submitting…' : uid ? 'Submit claim for review' : 'Sign in to continue'}</button>
            <p className="text-[10px] leading-relaxed text-slate-400">Claims are reviewed manually. OGas may request evidence of authority and current facility documentation. A listing remains unclaimed and cannot receive orders until approved and separately verified.</p>
          </form>
        )}
      </div>
    </main>
  );
}
