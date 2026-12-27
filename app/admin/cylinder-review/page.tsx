'use client';
import { useState } from 'react';
import Link from 'next/link';
import { authHeaders } from '@/lib/client-auth';

type Report = { id: string; serial: string; reportedBy: string; incidentDate: string; note: string };
export default function CylinderReview() {
  const [reports, setReports] = useState<Report[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function call(body?: object) {
    const headers = await authHeaders();
    const r = await fetch('/api/cylinder-passport?review=1', { method: body ? 'POST' : 'GET', headers, ...(body ? {body: JSON.stringify(body)} : {}), cache: 'no-store' });
    const d = await r.json();
    if (!r.ok || !d.success) throw new Error(d.message || 'Request failed');
    return d;
  }
  async function load() {
    setBusy(true); setMessage('');
    try { const d = await call(); setReports(d.reports); setMessage(d.reports.length ? 'Pending reports (up to 100)' : 'No pending reports'); }
    catch(e) { setMessage(e instanceof Error ? e.message : 'Request failed'); }
    finally { setBusy(false); }
  }
  async function review(id: string, decision: string) {
    if (!window.confirm('Have you independently reviewed this report? Confirm decision?')) return;
    setBusy(true);
    try { await call({action:'review', reportId:id, decision}); await load(); }
    catch(e) { setMessage(e instanceof Error ? e.message : 'Request failed'); }
    finally { setBusy(false); }
  }
  return <main className="max-w-2xl mx-auto p-5 space-y-4">
    <Link href="/admin/sellers">← Admin</Link><h1 className="text-2xl font-bold">Cylinder theft review</h1>
    <p>Verify ownership and evidence independently before approving. Approval creates a network-wide warning.</p>
    <button disabled={busy} className="bg-teal-700 text-white rounded-lg p-3" onClick={load}>Load pending reports</button>
    <p role="status">{message}</p>
    {reports.map(r => <section key={r.id} className="border rounded-xl p-4 space-y-2">
      <strong>{r.serial}</strong><p>Reporter UID: {r.reportedBy}</p><p>Incident: {r.incidentDate}</p><p>{r.note}</p>
      <button disabled={busy} className="bg-teal-700 text-white p-2 rounded mr-3" onClick={() => review(r.id,'approved')}>Approve</button>
      <button disabled={busy} className="border p-2 rounded" onClick={() => review(r.id,'rejected')}>Reject</button>
    </section>)}
  </main>;
}
