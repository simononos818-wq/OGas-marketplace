'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authHeaders } from '@/lib/client-auth';
import { useAuth } from '../../hooks/useAuth';

type Cylinder = { id: string; serialOriginal: string; manufacturer: string; capacityKg: number; theftStatus: string };
export default function CylinderPassportPage() {
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Cylinder[]>([]);
  const [serial, setSerial] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [capacity, setCapacity] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reportId, setReportId] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState('');
  async function request(body?: object, review = false) {
    const headers = await authHeaders();
    const res = await fetch('/api/cylinder-passport' + (review ? '?review=1' : ''), { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Request failed');
    return data;
  }
  async function refresh() { const d = await request(); setItems(d.cylinders); }
  useEffect(() => { if (user) refresh().catch(e => setMessage(e.message)); }, [user]);
  async function act(action: string) {
    setBusy(true); setMessage('');
    try {
      const d = await request({ action, serial, manufacturer, capacityKg: capacity, id: reportId, note, incidentDate: date });
      if (action === 'check') setMessage(d.result === 'reported_stolen' ? 'REPORTED STOLEN — DO NOT ACCEPT. Contact OGas support.' : 'No confirmed theft report found. This does not establish ownership or safety.');
      if (action === 'register') { setMessage('Cylinder registered as self-declared.'); setSerial(''); await refresh(); }
      if (action === 'report') { setMessage('Report submitted for admin review.'); setReportId(''); setNote(''); setDate(''); await refresh(); }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Request failed'); } finally { setBusy(false); }
  }
  const field = 'w-full rounded-lg border border-gray-300 p-3 text-black bg-white';
  const btn = 'rounded-lg bg-teal-700 text-white px-4 py-3 font-semibold disabled:opacity-50';
  return <main className="max-w-2xl mx-auto p-5 space-y-5">
    <Link href="/seller/dashboard" className="text-teal-700">← Seller dashboard</Link>
    <h1 className="text-3xl font-bold">OGas Cylinder Passport</h1>
    <p>Register your cylinders and check for confirmed theft reports before accepting a cylinder.</p>
    {loading ? <p>Loading…</p> : !user ? <Link href="/seller/login">Sign in as a seller</Link> : <>
    {message && <p role="status" className="rounded-lg border p-3">{message}</p>}
    <section className="space-y-3 border rounded-xl p-4">
      <h2 className="text-xl font-bold">Check a cylinder</h2>
      <input className={field} placeholder="Manufacturer serial number" value={serial} onChange={e => setSerial(e.target.value)} />
      <button className={btn} disabled={busy || !serial.trim()} onClick={() => act('check')}>Check theft status</button>
    </section>
    <section className="space-y-3 border rounded-xl p-4">
      <h2 className="text-xl font-bold">Register a cylinder</h2>
      <p>Use the serial stamped on the cylinder in the field above.</p>
      <input className={field} placeholder="Manufacturer" value={manufacturer} onChange={e => setManufacturer(e.target.value)} />
      <input className={field} placeholder="Capacity (kg)" type="number" value={capacity} onChange={e => setCapacity(e.target.value)} />
      <button className={btn} disabled={busy || !serial.trim() || !manufacturer.trim() || !capacity} onClick={() => act('register')}>Register cylinder</button>
    </section>
    <section className="space-y-3 border rounded-xl p-4">
      <h2 className="text-xl font-bold">My cylinders</h2>
      {!items.length && <p>No cylinders loaded.</p>}
      {items.map(c => <div key={c.id} className="border rounded-lg p-3">
        <strong>{c.serialOriginal}</strong><p>{c.manufacturer} · {c.capacityKg} kg</p>
        <p>{c.theftStatus === 'reported_stolen' ? 'Reported stolen' : 'Self-declared registration'}</p>
        <button className="underline" onClick={() => setReportId(c.id)}>Report stolen</button>
      </div>)}
      {reportId && <div className="space-y-2">
        <label>Incident date<input className={field} type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <textarea className={field} placeholder="Describe the incident (no accusations or sensitive details)" value={note} onChange={e => setNote(e.target.value)} />
        <button className={btn} disabled={busy || !note.trim() || !date} onClick={() => act('report')}>Submit for review</button>
        <button className="underline ml-3" onClick={() => setReportId('')}>Cancel</button>
      </div>}
    </section>
    </>}
  </main>;
}
