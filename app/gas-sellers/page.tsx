'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, Search, Store, ShieldAlert } from 'lucide-react';
import { DELTA_GAS_BUSINESSES } from '@/lib/business-directory';

const NAVY = '#16305e';
const TEAL = '#12a5b0';

export default function GasSellerDiscoveryPage() {
  const [search, setSearch] = useState('');
  const [town, setTown] = useState('All Delta');
  const towns = useMemo(() => ['All Delta', ...Array.from(new Set(DELTA_GAS_BUSINESSES.map((b) => b.town))).sort()], []);
  const results = useMemo(() => DELTA_GAS_BUSINESSES.filter((b) => {
    const matchesTown = town === 'All Delta' || b.town === town;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [b.name, b.address, b.town, b.category].join(' ').toLowerCase().includes(term);
    return matchesTown && matchesSearch;
  }), [search, town]);

  return (
    <main className="min-h-dvh bg-[#f4f6f8] pb-10" style={{ maxWidth: 560, margin: '0 auto' }}>
      <header className="px-4 pt-5 pb-5 text-white" style={{ background: 'linear-gradient(135deg,#16305e,#245089)' }}>
        <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold mb-4" style={{ color: '#c9d9e6' }}>
          <ArrowLeft size={15} /> Back to OGas
        </Link>
        <div className="flex items-center gap-2 mb-2"><Store size={19} color="#2dd4c2" /><span className="text-xs font-bold tracking-wide" style={{ color: '#9fb4d8' }}>OGAS BUSINESS DISCOVERY</span></div>
        <h1 className="text-2xl font-black leading-tight">Find gas businesses near you</h1>
        <p className="text-sm mt-2 leading-relaxed" style={{ color: '#c9d9e6' }}>
          Discover LPG refill plants, depots and suppliers across Delta State. Find a business, then invite its owner to claim the profile on OGas.
        </p>
        <div className="relative mt-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2" size={16} color="#7b8794" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search business, town or area"
            className="w-full rounded-xl bg-white py-3 pl-10 pr-3 text-sm outline-none" style={{ color: NAVY }} />
        </div>
        <div className="flex gap-2 overflow-x-auto mt-3 pb-1">
          {towns.map((item) => <button key={item} onClick={() => setTown(item)}
            className="shrink-0 rounded-full px-3 py-2 text-[11px] font-bold"
            style={town === item ? { background: TEAL, color: '#fff' } : { background: 'rgba(255,255,255,.13)', color: '#d7e3ef' }}>{item}</button>)}
        </div>
      </header>

      <section className="px-3 pt-4">
        <div className="flex items-center justify-between mb-3">
          <div><p className="text-sm font-black" style={{ color: NAVY }}>{results.length} business profiles</p><p className="text-[11px] text-slate-500">Public directory leads · unclaimed</p></div>
          <span className="text-[10px] font-bold rounded-full px-2.5 py-1" style={{ background: '#e6f7f8', color: NAVY }}>Delta State</span>
        </div>

        <div className="rounded-xl p-3 mb-3 flex gap-2.5" style={{ background: '#fff8e8', border: '1px solid #f2dfb3' }}>
          <ShieldAlert size={17} color="#9a6b13" className="shrink-0 mt-0.5" />
          <p className="text-[10.5px] leading-relaxed" style={{ color: '#73551b' }}>
            These are discovery listings, not OGas-approved sellers. Addresses and business activities need owner confirmation. No business on this page can receive an OGas order until its claim and required compliance checks are reviewed.
          </p>
        </div>

        <div className="space-y-2.5">
          {results.map((business) => (
            <article key={business.slug} className="bg-white rounded-2xl p-3.5" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#e6f7f8' }}><Store size={19} color={TEAL} /></div>
                <div className="flex-1 min-w-0">
                  <h2 className="font-extrabold text-[13px]" style={{ color: NAVY }}>{business.name}</h2>
                  <p className="text-[10px] mt-1 flex items-start gap-1 text-slate-500"><MapPin size={11} className="shrink-0 mt-0.5" />{business.address}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className="rounded-md px-2 py-1 text-[9px] font-bold" style={{ background: '#eef2f7', color: NAVY }}>{business.category}</span>
                    <span className="rounded-md px-2 py-1 text-[9px] font-bold" style={{ background: '#fff4dc', color: '#8a6219' }}>Unclaimed profile</span>
                  </div>
                  <p className="text-[10px] leading-relaxed mt-2 text-slate-500">{business.description}</p>
                </div>
              </div>
              <div className="flex items-center justify-between border-t mt-3 pt-3" style={{ borderColor: '#edf0f3' }}>
                <span className="text-[9px] font-semibold text-slate-400">Not yet taking OGas orders</span>
                <Link href={`/claim-business/${business.slug}`} className="rounded-lg px-3 py-2 text-[10px] font-extrabold text-white" style={{ background: NAVY }}>Claim this business</Link>
              </div>
            </article>
          ))}
          {results.length === 0 && <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500">No matching businesses. Try another town or search term.</div>}
        </div>
        <p className="text-center text-[10px] text-slate-400 mt-5">Know a gas business owner? Share this page and ask them to claim their profile.</p>
      </section>
    </main>
  );
}
