'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Store, ShieldCheck, CheckCircle2, Loader2 } from 'lucide-react';
import { auth } from '@/lib/firebase';

const towns = ['Ughelli', 'Warri', 'Effurun', 'Asaba', 'Sapele', 'Agbor', 'Oleh', 'Ozoro', 'Other'];

export default function ClaimShopPage() {
  const router = useRouter();
  const [form, setForm] = useState({ businessName: '', contactName: '', phone: '', town: 'Ughelli', address: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function update(key: keyof typeof form, value: string) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    const user = auth.currentUser;
    if (!user) {
      router.push('/login?redirect=/seller/claim');
      return;
    }
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/seller-claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not submit your claim.');
      setSuccess(result.message || 'Claim submitted.');
      setForm({ businessName: '', contactName: '', phone: '', town: 'Ughelli', address: '', notes: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f4f6f8] px-4 pb-28 pt-5" style={{ maxWidth: 520, margin: '0 auto' }}>
      <Link href="/shops" className="inline-flex items-center gap-2 text-sm font-bold mb-5" style={{ color: '#16305e' }}>
        <ArrowLeft size={17} /> Back to gas shops
      </Link>

      <section className="rounded-3xl p-5 text-white mb-5" style={{ background: 'linear-gradient(135deg,#16305e,#245089)' }}>
        <div className="w-11 h-11 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'rgba(45,212,194,.16)', color: '#2dd4c2' }}>
          <Store size={23} />
        </div>
        <p className="text-[10px] font-extrabold tracking-[.18em] mb-2" style={{ color: '#2dd4c2' }}>DELTA STATE SELLER NETWORK</p>
        <h1 className="text-2xl font-extrabold leading-tight">Is this your gas shop?</h1>
        <p className="text-sm mt-2 leading-6" style={{ color: '#d4e0f0' }}>Tell us about your business. Our team will contact you to confirm ownership, location and onboarding details.</p>
      </section>

      <section className="bg-white rounded-2xl p-4 mb-4 border" style={{ borderColor: '#e5eaf0' }}>
        <div className="flex gap-3 items-start">
          <ShieldCheck size={20} style={{ color: '#12a5b0' }} className="shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-extrabold" style={{ color: '#16305e' }}>A claim is not a verification badge</p>
            <p className="text-xs leading-5 mt-1" style={{ color: '#667085' }}>Your shop will not appear as verified or receive orders until OGas completes its checks and approves your seller account.</p>
          </div>
        </div>
      </section>

      {success && <div className="rounded-xl p-3 mb-4 bg-emerald-50 text-emerald-800 text-sm font-semibold flex gap-2"><CheckCircle2 size={18} />{success}</div>}
      {error && <div role="alert" className="rounded-xl p-3 mb-4 bg-red-50 text-red-700 text-sm font-semibold">{error}</div>}

      <form onSubmit={submit} className="bg-white rounded-2xl p-4 space-y-4 border" style={{ borderColor: '#e5eaf0' }}>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Gas shop / business name
          <input required minLength={2} maxLength={100} value={form.businessName} onChange={e => update('businessName', e.target.value)} placeholder="e.g. ABC Gas Services" className="mt-1.5 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#12a5b0]" />
        </label>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Your full name
          <input required minLength={2} maxLength={80} value={form.contactName} onChange={e => update('contactName', e.target.value)} placeholder="Name of owner or authorised manager" className="mt-1.5 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#12a5b0]" />
        </label>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Business phone / WhatsApp
          <input required type="tel" maxLength={24} value={form.phone} onChange={e => update('phone', e.target.value)} placeholder="+234..." className="mt-1.5 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#12a5b0]" />
        </label>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Town / city
          <select value={form.town} onChange={e => update('town', e.target.value)} className="mt-1.5 w-full rounded-xl border p-3 text-sm bg-white">
            {towns.map(town => <option key={town}>{town}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Shop address or nearest landmark <span className="font-normal text-slate-400">(optional)</span>
          <input maxLength={180} value={form.address} onChange={e => update('address', e.target.value)} placeholder="Street, junction or nearby landmark" className="mt-1.5 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#12a5b0]" />
        </label>
        <label className="block text-xs font-bold" style={{ color: '#344054' }}>Anything we should know? <span className="font-normal text-slate-400">(optional)</span>
          <textarea maxLength={500} rows={3} value={form.notes} onChange={e => update('notes', e.target.value)} placeholder="Best time to call, delivery coverage, or questions..." className="mt-1.5 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#12a5b0]" />
        </label>
        <button disabled={busy} className="w-full rounded-xl py-3.5 text-white font-extrabold text-sm disabled:opacity-60 flex items-center justify-center gap-2" style={{ background: '#12a5b0' }}>
          {busy ? <><Loader2 size={17} className="animate-spin" /> Sending claim...</> : 'Submit shop claim'}
        </button>
        <p className="text-[11px] leading-5 text-center text-slate-500">By submitting, you confirm you are the owner or authorised representative of this business. Your details are used by OGas to review this claim.</p>
      </form>
    </main>
  );
}
