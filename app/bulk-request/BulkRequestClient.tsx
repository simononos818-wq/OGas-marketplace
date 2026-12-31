'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { auth } from '@/lib/firebase';
import { ArrowLeft, ShieldCheck, Send } from 'lucide-react';

export default function BulkRequestClient() {
  const [tonnes, setTonnes] = useState('2');
  const [destination, setDestination] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [specification, setSpecification] = useState('Commercial LPG');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true); setError(''); setMessage('');
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in before submitting a bulk sourcing request.');
      const token = await user.getIdToken();
      const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `ogas-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const response = await fetch('/api/bulk-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        cache: 'no-store',
        body: JSON.stringify({ tonnes, destination, deliveryDate, specification, notes, idempotencyKey }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Could not submit your request.');
      setMessage(`Request received. Reference: ${data.requestId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    } finally { setLoading(false); }
  }

  return <main className="min-h-dvh bg-[#f4f6f8] px-4 py-5 text-[#16305e]" style={{ maxWidth: 560, margin: '0 auto' }}>
    <Link href="/assistant" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#087653]"><ArrowLeft size={16}/> Back to OGas AI</Link>
    <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#087653] to-[#0a7f88] p-5 text-white">
      <div className="text-xs font-bold tracking-wider text-white/80">OGAS COMMERCIAL SOURCING</div>
      <h1 className="mt-2 text-2xl font-black">Request bulk LPG</h1>
      <p className="mt-2 text-sm leading-relaxed text-white/85">Tell us what your plant needs. OGas will register the request and coordinate supplier quotations.</p>
    </div>
    <form onSubmit={submit} className="mt-4 space-y-4 rounded-2xl bg-white p-4 shadow-sm">
      <label className="block text-sm font-bold">Quantity (metric tonnes)
        <input type="number" min="1" max="50" step="0.5" required value={tonnes} onChange={e=>setTonnes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base"/>
      </label>
      <label className="block text-sm font-bold">Delivery destination / gas plant
        <input required minLength={5} maxLength={240} value={destination} onChange={e=>setDestination(e.target.value)} placeholder="Plant name, street, town and state" className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base"/>
      </label>
      <label className="block text-sm font-bold">Required delivery date (optional)
        <input type="date" value={deliveryDate} onChange={e=>setDeliveryDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base"/>
      </label>
      <label className="block text-sm font-bold">Product specification
        <input required minLength={3} maxLength={120} value={specification} onChange={e=>setSpecification(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base"/>
      </label>
      <label className="block text-sm font-bold">Additional requirements (optional)
        <textarea maxLength={1000} rows={3} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Delivery terms, unloading arrangements or other requirements" className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base"/>
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error} <Link href="/login" className="underline">Sign in</Link></p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{message}</p>}
      <button disabled={loading} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#087653] px-4 text-sm font-extrabold text-white disabled:opacity-50"><Send size={16}/>{loading ? 'Submitting securely…' : 'Submit sourcing request'}</button>
      <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500"><ShieldCheck size={16} className="shrink-0 text-emerald-700"/> Submission creates a sourcing request, not a confirmed purchase. Supplier identity, stock, price, payment terms and delivery must be independently confirmed before commitment. Never share passwords, OTPs or payment PINs.</p>
    </form>
  </main>;
}
