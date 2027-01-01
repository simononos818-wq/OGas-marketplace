'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthContext } from '@/app/context/AuthContext';
import { authHeaders } from '@/lib/client-auth';
import { ArrowLeft, Building2, RefreshCw, ShieldCheck, Phone, Mail, MapPin, Save } from 'lucide-react';

type Lead = {
  id: string;
  leadType: string;
  businessType: string;
  businessName: string;
  contactName: string;
  phone: string;
  email?: string | null;
  location: string;
  message?: string | null;
  status: string;
  lastContactNote?: string;
  createdAt?: string | null;
};

const STATUSES = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['info_requested', 'More information requested'],
  ['under_review', 'Under review'],
  ['approved', 'Approved partner'],
  ['rejected', 'Not proceeding'],
  ['closed', 'Closed'],
] as const;

const TYPE_LABELS: Record<string, string> = {
  lpg_plant: 'LPG plant',
  depot: 'Depot',
  distributor: 'Distributor',
  cylinder_supplier: 'Cylinder supplier',
  logistics: 'Logistics',
  finance: 'Finance / lender',
  other: 'Other',
};

export default function AdminLeadsPage() {
  const router = useRouter();
  const { user, userData, loading: authLoading } = useAuthContext();
  const isAdmin = userData?.role === 'admin' || user?.email === 'simononos818@gmail.com';
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await authHeaders();
      const response = await fetch('/api/partner-leads', { headers, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Could not load leads');
      setLeads(data.leads || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load leads');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.replace('/login'); return; }
    if (!isAdmin) { router.replace('/'); return; }
    void load();
  }, [authLoading, user, isAdmin, router, load]);

  const updateLead = async (lead: Lead, status: string) => {
    setSaving(lead.id);
    setError('');
    try {
      const headers = await authHeaders();
      const response = await fetch('/api/partner-leads', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id: lead.id, status, note: notes[lead.id] ?? lead.lastContactNote ?? '' }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Could not update lead');
      setLeads((prev) => prev.map((item) => item.id === lead.id ? { ...item, status, lastContactNote: notes[lead.id] ?? item.lastContactNote } : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update lead');
    } finally {
      setSaving(null);
    }
  };

  const visible = leads.filter((lead) => filter === 'all' || lead.status === filter);
  const count = (status: string) => leads.filter((lead) => lead.status === status).length;

  if (authLoading || loading) return <main className="min-h-screen grid place-items-center text-[#16305e]">Loading OGas leads…</main>;

  return (
    <main className="min-h-screen bg-[#f4f6f8] px-4 py-6 text-[#16305e]">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/admin/sellers" className="inline-flex items-center gap-2 text-xs font-bold text-[#0a7f88]"><ArrowLeft size={15}/> Seller approval</Link>
            <h1 className="mt-2 text-2xl font-black">OGas partner leads</h1>
            <p className="mt-1 text-sm text-slate-600">Prospective sellers, suppliers and business partners who submitted interest through the homepage.</p>
          </div>
          <button onClick={() => void load()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-sm font-bold shadow-sm"><RefreshCw size={15}/> Refresh</button>
        </header>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['All leads', leads.length, 'all'],
            ['New', count('new'), 'new'],
            ['Contacted', count('contacted'), 'contacted'],
            ['Under review', count('under_review'), 'under_review'],
          ].map(([label, value, key]) => (
            <button key={String(key)} onClick={() => setFilter(String(key))} className={`rounded-2xl p-3 text-left shadow-sm ${filter === key ? 'bg-[#16305e] text-white' : 'bg-white'}`}>
              <span className="block text-xs font-semibold opacity-75">{label}</span><span className="mt-1 block text-2xl font-black">{value}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {STATUSES.map(([value, label]) => <button key={value} onClick={() => setFilter(value)} className={`rounded-full px-3 py-2 text-xs font-bold ${filter === value ? 'bg-[#0a7f88] text-white' : 'bg-white text-slate-600'}`}>{label}</button>)}
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        <section className="mt-4 space-y-3">
          {visible.map((lead) => (
            <article key={lead.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#0a7f88]"><Building2 size={15}/>{lead.leadType === 'seller_interest' ? 'Prospective OGas seller' : (TYPE_LABELS[lead.businessType] || lead.businessType)}</div>
                  <h2 className="mt-1 text-lg font-black">{lead.businessName}</h2>
                  <p className="text-sm text-slate-600">Contact: {lead.contactName}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{STATUSES.find(([v]) => v === lead.status)?.[1] || lead.status}</span>
              </div>
              <div className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
                <div className="flex flex-wrap items-center gap-3">
                  <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-2 font-semibold text-[#0a7f88]"><Phone size={14}/>{lead.phone}</a>
                  <a href={`https://wa.me/${lead.phone.replace(/\\D/g, '').replace(/^0/, '234')}`} target="_blank" rel="noreferrer" className="text-xs font-extrabold text-[#0a7f88] underline">WhatsApp</a>
                </div>
                {lead.email && <a href={`mailto:${lead.email}`} className="flex items-center gap-2 font-semibold text-[#0a7f88]"><Mail size={14}/>{lead.email}</a>}
                <p className="flex items-center gap-2 sm:col-span-2"><MapPin size={14}/>{lead.location}</p>
              </div>
              {lead.message && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{lead.message}</p>}
              <p className="mt-2 text-[11px] text-slate-400">Submitted {lead.createdAt ? new Date(lead.createdAt).toLocaleString() : 'just now'}</p>
              <label className="mt-3 block text-xs font-bold text-slate-600">Follow-up note</label>
              <textarea value={notes[lead.id] ?? lead.lastContactNote ?? ''} onChange={(e) => setNotes((prev) => ({ ...prev, [lead.id]: e.target.value }))} rows={2} maxLength={1000} placeholder="Record who you spoke to, what was agreed, or the next action…" className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#0a7f88]"/>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select value={lead.status} onChange={(e) => void updateLead(lead, e.target.value)} disabled={saving === lead.id} className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold">
                  {STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button onClick={() => void updateLead(lead, lead.status)} disabled={saving === lead.id} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-bold text-white disabled:opacity-50">{saving === lead.id ? 'Saving…' : <><Save size={15}/> Save note</>}</button>
              </div>
            </article>
          ))}
          {!visible.length && <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500"><ShieldCheck size={28} className="mx-auto mb-2 text-[#0a7f88]"/>No leads in this view yet.</div>}
        </section>
        <footer className="mt-8 rounded-2xl bg-[#16305e] p-4 text-sm text-white">
          Seller applications and final verification are managed separately. <Link href="/admin/sellers" className="font-extrabold underline">Open seller approval dashboard</Link> to inspect submitted shop evidence and approve or reject sellers.
        </footer>
      </div>
    </main>
  );
}
