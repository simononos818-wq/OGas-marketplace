'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthContext } from '@/app/context/AuthContext';
import { authHeaders } from '@/lib/client-auth';
import { RefreshCw, ShieldCheck, ClipboardList } from 'lucide-react';

const ADMIN_EMAILS = ['simononos818@gmail.com'];
type BulkRequest = {
  id: string; buyerId: string; buyerEmail: string; quantityTonnes: number;
  destination: string; deliveryDate: string | null; specification: string;
  notes: string; status: string; internalNote: string; createdAt: string | null;
};
const STATUSES = ['sourcing_required', 'reviewing', 'quotation_requested', 'quoted', 'completed', 'cancelled'];

export default function AdminBulkRequestsPage() {
  const router = useRouter();
  const { user, userData, loading: authLoading } = useAuthContext();
  const [requests, setRequests] = useState<BulkRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const isAdmin = userData?.role === 'admin' || ADMIN_EMAILS.includes(user?.email || '');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/bulk-requests', { headers, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Could not load requests.');
      setRequests(data.requests || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load requests.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.push('/login'); return; }
    if (!isAdmin) { router.push('/'); return; }
    void load();
  }, [user, authLoading, isAdmin, load, router]);

  const update = async (item: BulkRequest, status: string, internalNote: string) => {
    setBusy(item.id); setError('');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/bulk-requests', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: item.id, status, internalNote }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Update failed.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Update failed.'); }
    finally { setBusy(null); }
  };

  return <main className="min-h-dvh bg-slate-50 px-4 py-6 text-slate-900">
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/sellers" className="text-sm font-bold text-emerald-800">← Admin</Link>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div><h1 className="text-2xl font-black">Bulk LPG sourcing requests</h1><p className="mt-1 text-sm text-slate-600">Review buyer requirements and coordinate supplier quotations.</p></div>
        <button onClick={load} className="rounded-lg border bg-white p-3" aria-label="Refresh requests"><RefreshCw size={18}/></button>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="mt-8 text-sm text-slate-500">Loading requests…</p> : requests.length === 0 ? <div className="mt-8 rounded-xl bg-white p-6 text-center"><ClipboardList className="mx-auto text-slate-400"/><p className="mt-2 font-bold">No bulk requests yet</p></div> :
        <div className="mt-5 space-y-4">{requests.map((item) => <article key={item.id} className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">{item.quantityTonnes} MT LPG</h2><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{item.status.replaceAll('_',' ')}</span></div>
          <p className="mt-2 text-sm"><strong>Destination:</strong> {item.destination}</p>
          <p className="mt-1 text-sm"><strong>Specification:</strong> {item.specification}</p>
          <p className="mt-1 text-sm"><strong>Delivery date:</strong> {item.deliveryDate || 'To be agreed'}</p>
          <p className="mt-1 text-sm"><strong>Buyer:</strong> {item.buyerEmail || item.buyerId}</p>
          {item.notes && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{item.notes}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
            <select id={'status-'+item.id} defaultValue={item.status} className="rounded-lg border p-2 text-sm">{STATUSES.map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select>
            <input id={'note-'+item.id} defaultValue={item.internalNote} placeholder="Internal follow-up note" maxLength={1000} className="rounded-lg border p-2 text-sm"/>
            <button disabled={busy===item.id} onClick={()=>update(item,(document.getElementById('status-'+item.id) as HTMLSelectElement).value,(document.getElementById('note-'+item.id) as HTMLInputElement).value)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy===item.id?'Saving…':'Save'}</button>
          </div>
          {item.createdAt && <p className="mt-2 text-xs text-slate-400">Received {new Date(item.createdAt).toLocaleString()}</p>}
        </article>)}</div>}
      <p className="mt-6 flex items-start gap-2 text-xs text-slate-500"><ShieldCheck size={15} className="shrink-0"/> Only authorised admins can view and update these requests. A request is not a confirmed quotation or sale until supplier terms are verified.</p>
    </div>
  </main>;
}
