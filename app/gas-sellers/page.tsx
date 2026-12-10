'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, Search, Store, ShieldAlert, ExternalLink, Loader2 } from 'lucide-react';
import { DELTA_GAS_BUSINESSES } from '@/lib/business-directory';

const NAVY = '#16305e';
const TEAL = '#12a5b0';
const STATES = [
  'Abia State','Adamawa State','Akwa Ibom State','Anambra State','Bauchi State','Bayelsa State',
  'Benue State','Borno State','Cross River State','Delta State','Ebonyi State','Edo State',
  'Ekiti State','Enugu State','Federal Capital Territory','Gombe State','Imo State','Jigawa State',
  'Kaduna State','Kano State','Katsina State','Kebbi State','Kogi State','Kwara State','Lagos State',
  'Nasarawa State','Niger State','Ogun State','Ondo State','Osun State','Oyo State','Plateau State',
  'Rivers State','Sokoto State','Taraba State','Yobe State','Zamfara State',
];

type MapLead = {
  id: string;
  name: string;
  address: string;
  state: string;
  latitude: number;
  longitude: number;
  category: string;
  source: string;
  sourceUrl: string;
  verificationStatus: 'unverified_map_lead';
  canReceiveOrders: false;
};

export default function GasSellerDiscoveryPage() {
  const [search, setSearch] = useState('');
  const [state, setState] = useState('Delta State');
  const [leads, setLeads] = useState<MapLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      setLoaded(false);
      try {
        const response = await fetch('/api/plant-discovery?state=' + encodeURIComponent(state), { signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load map listings.');
        setLeads(Array.isArray(result.businesses) ? result.businesses : []);
        setLoaded(true);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Discovery is temporarily unavailable.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [state]);

  const mapResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter((b) => !term || [b.name, b.address, b.category, b.state].join(' ').toLowerCase().includes(term));
  }, [leads, search]);

  const deltaLeads = useMemo(() => {
    if (state !== 'Delta State') return [];
    const term = search.trim().toLowerCase();
    return DELTA_GAS_BUSINESSES.filter((b) =>
      !term || [b.name, b.address, b.town, b.category].join(' ').toLowerCase().includes(term)
    );
  }, [state, search]);

  return (
    <main className="min-h-dvh bg-[#f4f6f8] pb-10" style={{ maxWidth: 760, margin: '0 auto' }}>
      <header className="px-4 pt-5 pb-5 text-white" style={{ background: 'linear-gradient(135deg,#16305e,#245089)' }}>
        <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold mb-4" style={{ color: '#c9d9e6' }}>
          <ArrowLeft size={15} /> Back to OGas
        </Link>
        <div className="flex items-center gap-2 mb-2"><Store size={19} color="#2dd4c2" /><span className="text-xs font-bold tracking-wide" style={{ color: '#9fb4d8' }}>OGAS NATIONAL BUSINESS DISCOVERY</span></div>
        <h1 className="text-2xl font-black leading-tight">Discover LPG businesses across Nigeria</h1>
        <p className="text-sm mt-2 leading-relaxed" style={{ color: '#c9d9e6' }}>
          Search mapped LPG facilities, refill businesses, depots and suppliers by state. Listings are leads for verification, not approved OGas sellers.
        </p>
        <label className="block mt-4 text-xs font-bold text-white">Choose a state or FCT
          <select value={state} onChange={(e) => setState(e.target.value)} className="mt-1 w-full rounded-xl bg-white py-3 px-3 text-sm outline-none" style={{ color: NAVY }}>
            {STATES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2" size={16} color="#7b8794" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search business, town or facility type"
            className="w-full rounded-xl bg-white py-3 pl-10 pr-3 text-sm outline-none" style={{ color: NAVY }} />
        </div>
      </header>

      <section className="px-3 pt-4">
        <div className="rounded-xl p-3 mb-3 flex gap-2.5" style={{ background: '#fff8e8', border: '1px solid #f2dfb3' }}>
          <ShieldAlert size={17} color="#9a6b13" className="shrink-0 mt-0.5" />
          <p className="text-[10.5px] leading-relaxed" style={{ color: '#73551b' }}>
            OpenStreetMap results are public map leads only. OGas has not confirmed ownership, licence, operating status, LPG stock, prices or facility suitability. These listings cannot receive orders. Manual business and regulatory checks are required first.
          </p>
        </div>

        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-sm font-black" style={{ color: NAVY }}>{loading ? 'Searching map listings…' : mapResults.length + deltaLeads.length + ' discovery leads'}</p>
            <p className="text-[11px] text-slate-500">{state} · OpenStreetMap + existing OGas research leads</p>
          </div>
          {loading && <Loader2 size={18} className="animate-spin" color={TEAL} />}
        </div>

        {error && <div className="rounded-xl bg-white p-4 mb-3 text-sm text-red-700">{error} You can retry by selecting the state again.</div>}

        {mapResults.map((business) => (
          <article key={business.id} className="bg-white rounded-2xl p-3.5 mb-2.5" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#e6f7f8' }}><Store size={19} color={TEAL} /></div>
              <div className="flex-1 min-w-0">
                <h2 className="font-extrabold text-[13px]" style={{ color: NAVY }}>{business.name}</h2>
                <p className="text-[10px] mt-1 flex items-start gap-1 text-slate-500"><MapPin size={11} className="shrink-0 mt-0.5" />{business.address}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="rounded-md px-2 py-1 text-[9px] font-bold bg-slate-100" style={{ color: NAVY }}>{business.category}</span>
                  <span className="rounded-md px-2 py-1 text-[9px] font-bold" style={{ background: '#fff4dc', color: '#8a6219' }}>Unverified map lead</span>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between border-t mt-3 pt-3" style={{ borderColor: '#edf0f3' }}>
              <span className="text-[9px] font-semibold text-slate-400">Not accepting OGas orders</span>
              <a href={business.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] font-bold" style={{ color: NAVY }}>View map source <ExternalLink size={11} /></a>
            </div>
          </article>
        ))}

        {deltaLeads.map((business) => (
          <article key={business.slug} className="bg-white rounded-2xl p-3.5 mb-2.5" style={{ boxShadow: '0 2px 8px rgba(20,30,50,.06)' }}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#e6f7f8' }}><Store size={19} color={TEAL} /></div>
              <div className="flex-1 min-w-0">
                <h2 className="font-extrabold text-[13px]" style={{ color: NAVY }}>{business.name}</h2>
                <p className="text-[10px] mt-1 flex items-start gap-1 text-slate-500"><MapPin size={11} className="shrink-0 mt-0.5" />{business.address}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="rounded-md px-2 py-1 text-[9px] font-bold bg-slate-100" style={{ color: NAVY }}>{business.category}</span>
                  <span className="rounded-md px-2 py-1 text-[9px] font-bold" style={{ background: '#fff4dc', color: '#8a6219' }}>Unclaimed research lead</span>
                </div>
                <p className="text-[10px] leading-relaxed mt-2 text-slate-500">{business.description}</p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t mt-3 pt-3" style={{ borderColor: '#edf0f3' }}>
              <span className="text-[9px] font-semibold text-slate-400">Not accepting OGas orders</span>
              <Link href={`/claim-business/${business.slug}`} className="rounded-lg px-3 py-2 text-[10px] font-extrabold text-white" style={{ background: NAVY }}>Claim this business</Link>
            </div>
          </article>
        ))}

        {!loading && loaded && mapResults.length === 0 && deltaLeads.length === 0 && (
          <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500">No LPG-related map entries were found for this state. This does not mean there are no LPG facilities there; map coverage may be incomplete.</div>
        )}
        <p className="text-center text-[10px] text-slate-400 mt-5">Map data © OpenStreetMap contributors · Results depend on community mapping coverage.</p>
      </section>
    </main>
  );
}
