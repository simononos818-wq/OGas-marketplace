'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, Flame, MapPin, Menu, Search, ShieldCheck, Scale, Store, Truck, Wallet, X, Zap } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { sellerVerified } from '@/lib/fields';
import { useSellers } from './hooks/useSellers';
import SafetyTips from '@/components/SafetyTips';

type SortMode = 'price' | 'nearest';

export default function HomePage() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationState, setLocationState] = useState<'idle' | 'loading' | 'granted' | 'denied'>('idle');
  const [sort, setSort] = useState<SortMode>('price');
  const [search, setSearch] = useState('');
  const [uid, setUid] = useState<string | null>(null);
  const [hasFilled, setHasFilled] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const { sellers, loading } = useSellers(coords?.lat ?? null, coords?.lng ?? null);

  const requestLocation = () => {
    if (!navigator.geolocation) { setLocationState('denied'); return; }
    setLocationState('loading');
    navigator.geolocation.getCurrentPosition(
      (position) => { setCoords({ lat: position.coords.latitude, lng: position.coords.longitude }); setLocationState('granted'); },
      () => setLocationState('denied'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 },
    );
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUid(user ? user.uid : null);
      if (!user) setHasFilled(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    (async () => {
      try {
        const ordersQuery = query(collection(db, 'orders'), where('buyerId', '==', uid), limit(1));
        const snapshot = await getDocs(ordersQuery);
        if (!cancelled) setHasFilled(!snapshot.empty);
      } catch { /* profile lookup must never block the marketplace */ }
    })();
    return () => { cancelled = true; };
  }, [uid]);

  const verifiedSellers = useMemo(
    () => sellers.filter((seller) => !seller.id.startsWith('seed_') && seller.isActive !== false && sellerVerified(seller) && Number(seller.pricePerKg) > 0),
    [sellers],
  );

  const visibleSellers = useMemo(() => {
    const term = search.trim().toLowerCase();
    const matches = verifiedSellers.filter((seller) =>
      !term || seller.businessName?.toLowerCase().includes(term) || seller.address?.toLowerCase().includes(term) || seller.city?.toLowerCase().includes(term) || seller.state?.toLowerCase().includes(term)
    );
    return [...matches].sort((a, b) => sort === 'nearest' && coords
      ? (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER)
      : Number(a.pricePerKg) - Number(b.pricePerKg));
  }, [verifiedSellers, search, sort, coords]);

  const formatDistance = (distance?: number) => {
    if (typeof distance !== 'number' || !Number.isFinite(distance) || distance >= 1000) return null;
    return distance < 1 ? Math.round(distance * 1000) + ' m away' : distance.toFixed(1) + ' km away';
  };

  return (
    <div className="ogas-homepage min-h-screen bg-[#f7f9fc] text-[#17243a]">
      <style jsx global>{'@media (min-width: 768px) { .ogas-phone:has(.ogas-homepage) > nav { display:none!important; } }'}</style>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[74px] max-w-6xl items-center justify-between gap-5 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="OGas home">
            <img src="/ogas-icon.svg" alt="" className="h-11 w-11 rounded-2xl" />
            <span><span className="block text-[22px] font-black leading-none tracking-tight text-[#16305e]">OGas</span><span className="mt-1 block text-[9px] font-bold tracking-[.2em] text-slate-500">GAS, MADE EASIER</span></span>
          </Link>
          <nav className="hidden items-center gap-8 text-[13px] font-semibold text-slate-600 md:flex">
            <a href="#how-it-works" className="hover:text-[#0b8994]">How it works</a><a href="#sellers" className="hover:text-[#0b8994]">Find gas</a><Link href="/sell" className="hover:text-[#0b8994]">For sellers</Link><Link href="/partners" className="hover:text-[#0b8994]">Partners</Link>
          </nav>
          <div className="hidden items-center gap-3 md:flex"><Link href="/login" className="px-3 py-2 text-[13px] font-bold text-[#16305e]">Sign in</Link><Link href="/shops" className="inline-flex items-center gap-2 rounded-xl bg-[#12a5b0] px-5 py-3 text-[13px] font-extrabold text-white shadow-lg shadow-teal-900/15 hover:bg-[#0d8e98]">Find cooking gas <ArrowUpRight size={16} /></Link></div>
          <button className="rounded-xl border border-slate-200 p-2 text-[#16305e] md:hidden" onClick={() => setMobileMenu((open) => !open)} aria-label="Toggle menu">{mobileMenu ? <X size={21} /> : <Menu size={21} />}</button>
        </div>
        {mobileMenu && <div className="mx-auto grid max-w-6xl gap-1 border-t border-slate-100 px-4 py-3 md:hidden"><a href="#how-it-works" onClick={() => setMobileMenu(false)} className="rounded-lg px-3 py-3 text-sm font-semibold">How it works</a><a href="#sellers" onClick={() => setMobileMenu(false)} className="rounded-lg px-3 py-3 text-sm font-semibold">Find gas</a><Link href="/sell" className="rounded-lg px-3 py-3 text-sm font-semibold">For sellers</Link><Link href="/partners" className="rounded-lg px-3 py-3 text-sm font-semibold">Partners</Link><Link href="/login" className="rounded-lg px-3 py-3 text-sm font-semibold">Sign in</Link></div>}
      </header>

      <main>
        <section className="overflow-hidden bg-[#102b52] text-white" style={{ backgroundImage: 'radial-gradient(circle at 80% 18%, rgba(18,165,176,.24), transparent 27%), radial-gradient(circle at 8% 100%, rgba(255,255,255,.08), transparent 30%)' }}>
          <div className="mx-auto grid min-h-[570px] max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.08fr_.92fr] lg:py-20">
            <div className="relative z-10 max-w-[650px]">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.08] px-4 py-2 text-[11px] font-bold tracking-wide text-[#bdeeed]"><span className="h-2 w-2 rounded-full bg-[#2dd4bf]" /> A simpler way to find cooking gas in Nigeria</div>
              <h1 className="max-w-[640px] text-[42px] font-black leading-[1.06] tracking-[-.04em] sm:text-[54px] lg:text-[62px]">Your next gas refill, <span className="text-[#38d3c5]">without the guesswork.</span></h1>
              <p className="mt-6 max-w-[540px] text-[16px] leading-8 text-blue-100/85 sm:text-[18px]">Find participating LPG sellers, compare live prices per kg and choose pickup or delivery where available. Know what you are ordering and keep a clear record of the weight delivered.</p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row"><a href="#sellers" className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-[#18b6b5] px-7 text-[14px] font-extrabold text-white shadow-xl shadow-black/20 hover:bg-[#0fa2a4]">Explore gas sellers <ArrowRight size={17} /></a><Link href="/sell" className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/[.07] px-7 text-[14px] font-bold text-white hover:bg-white/[.13]">I sell gas <Store size={17} /></Link></div>
              <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-[12px] font-semibold text-blue-100/75"><span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-[#43d8c8]" /> Seller checks</span><span className="inline-flex items-center gap-2"><Scale size={16} className="text-[#43d8c8]" /> Weighed refill records</span><span className="inline-flex items-center gap-2"><Wallet size={16} className="text-[#43d8c8]" /> Clear order records</span></div>
            </div>
            <div className="relative mx-auto w-full max-w-[470px]">
              <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-[#13a9ad]/20 blur-3xl" /><div className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-[#2dd4bf]/15 blur-3xl" />
              <div className="relative rounded-[30px] border border-white/15 bg-white p-5 text-[#17243a] shadow-[0_18px_50px_rgba(0,0,0,.22)] sm:p-7">
                <div className="flex items-center justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-slate-400">The OGas experience</p><h2 className="mt-1 text-[21px] font-black text-[#16305e]">A clearer refill journey</h2></div><span className="rounded-2xl bg-[#e8f8f6] p-3 text-[#0e9a9c]"><Flame size={25} /></span></div>
                <div className="mt-6 rounded-2xl bg-[#f3f7fb] p-4"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#16305e] text-white"><MapPin size={20} /></div><div className="min-w-0 flex-1"><p className="text-[11px] font-semibold text-slate-400">START WITH YOUR AREA</p><p className="mt-0.5 text-[14px] font-extrabold text-[#16305e]">Find sellers around you</p></div><ChevronDown size={17} className="text-slate-400" /></div><button onClick={requestLocation} disabled={locationState === 'loading'} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#12a5b0] px-4 text-[13px] font-extrabold text-white hover:bg-[#0d8e98] disabled:opacity-60"><MapPin size={15} />{locationState === 'loading' ? 'Finding your location…' : locationState === 'granted' ? 'Location found — refresh' : 'Use my current location'}</button>{locationState === 'denied' && <p className="mt-2 text-[11px] text-amber-700">Location access was unavailable. You can still browse sellers below.</p>}</div>
                <div className="mt-4 grid grid-cols-3 gap-2"><div className="rounded-xl border border-slate-100 p-3 text-center"><ShieldCheck className="mx-auto text-[#11999e]" size={21} /><p className="mt-2 text-[10px] font-extrabold text-[#16305e]">Seller checks</p></div><div className="rounded-xl border border-slate-100 p-3 text-center"><Scale className="mx-auto text-[#11999e]" size={21} /><p className="mt-2 text-[10px] font-extrabold text-[#16305e]">Weight records</p></div><div className="rounded-xl border border-slate-100 p-3 text-center"><Zap className="mx-auto text-[#11999e]" size={21} /><p className="mt-2 text-[10px] font-extrabold text-[#16305e]">Digital orders</p></div></div>
                <p className="mt-4 text-center text-[10px] leading-5 text-slate-400">Seller availability, price and delivery options are confirmed on each shop page.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-slate-200 bg-white"><div className="mx-auto grid max-w-6xl gap-5 px-4 py-7 sm:grid-cols-3 sm:px-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-[#e8f8f6] p-3 text-[#10999e]"><ShieldCheck size={22} /></span><div><p className="text-[13px] font-extrabold text-[#16305e]">Seller profiles reviewed</p><p className="mt-1 text-[11px] text-slate-500">Businesses are reviewed before they go live.</p></div></div><div className="flex items-center gap-3"><span className="rounded-xl bg-[#e8f8f6] p-3 text-[#10999e]"><Scale size={22} /></span><div><p className="text-[13px] font-extrabold text-[#16305e]">Weight made visible</p><p className="mt-1 text-[11px] text-slate-500">Orders can include the actual kg delivered.</p></div></div><div className="flex items-center gap-3"><span className="rounded-xl bg-[#e8f8f6] p-3 text-[#10999e]"><Wallet size={22} /></span><div><p className="text-[13px] font-extrabold text-[#16305e]">Clear digital records</p><p className="mt-1 text-[11px] text-slate-500">Keep your order details in one place.</p></div></div></div></section>

        <section id="sellers" className="scroll-mt-24 py-16 sm:py-20"><div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end"><div className="max-w-[650px]"><p className="text-[11px] font-black uppercase tracking-[.18em] text-[#0c999f]">The marketplace</p><h2 className="mt-3 text-[32px] font-black tracking-[-.035em] text-[#16305e] sm:text-[42px]">Find your next refill.</h2><p className="mt-3 text-[14px] leading-7 text-slate-500">Explore OGas seller listings, compare current per-kg prices and open a shop to check its latest availability.</p></div><button onClick={requestLocation} disabled={locationState === 'loading'} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 text-[12px] font-extrabold text-[#16305e] shadow-sm hover:border-[#12a5b0] md:self-auto"><MapPin size={15} className="text-[#0e9a9c]" />{locationState === 'loading' ? 'Finding location…' : locationState === 'granted' ? 'Refresh location' : 'Find sellers near me'}</button></div>
          <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center"><div className="flex min-h-12 flex-1 items-center gap-3 rounded-xl bg-[#f5f8fb] px-4"><Search size={18} className="shrink-0 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by seller, town or address" className="w-full bg-transparent text-[13px] text-[#16305e] outline-none placeholder:text-slate-400" /></div><div className="flex gap-2"><button onClick={() => setSort('price')} className={'min-h-11 rounded-xl px-4 text-[12px] font-extrabold ' + (sort === 'price' ? 'bg-[#16305e] text-white' : 'bg-[#f5f8fb] text-slate-600')}>Best price</button><button onClick={() => setSort('nearest')} disabled={!coords} className={'min-h-11 rounded-xl px-4 text-[12px] font-extrabold disabled:cursor-not-allowed disabled:opacity-40 ' + (sort === 'nearest' ? 'bg-[#16305e] text-white' : 'bg-[#f5f8fb] text-slate-600')}>Nearest</button></div></div>
          {loading ? <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl bg-white" />)}</div> : visibleSellers.length === 0 ? <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e8f8f6] text-[#10999e]"><Store size={26} /></span><h3 className="mt-4 text-[19px] font-black text-[#16305e]">{search ? 'No matching seller found' : 'More sellers are joining OGas'}</h3><p className="mx-auto mt-2 max-w-[470px] text-[13px] leading-6 text-slate-500">{search ? 'Try another business name or town, or browse the full seller directory.' : 'There are no currently listed verified sellers matching this view. Browse the directory or tell a gas business about OGas.'}</p><div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row"><Link href="/shops" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-5 text-[12px] font-extrabold text-white">Browse seller directory <ArrowRight size={15} /></Link><Link href="/sell" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 text-[12px] font-extrabold text-[#16305e]">List your gas business <Store size={15} /></Link></div></div> : <><div className="mt-5 flex items-center justify-between"><p className="text-[12px] font-semibold text-slate-500">{visibleSellers.length} verified seller{visibleSellers.length === 1 ? '' : 's'} shown</p>{locationState === 'denied' && <p className="text-[11px] text-slate-400">Browsing without location</p>}</div><div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleSellers.slice(0,9).map((seller) => { const distance = formatDistance(seller.distanceKm); return <article key={seller.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 transition duration-200 hover:-translate-y-1 hover:shadow-xl"><div className="flex items-start gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#e8f8f6] text-[#10999e]">{seller.shopPhotoUrl ? <img src={seller.shopPhotoUrl} alt="" className="h-full w-full object-cover" /> : <Flame size={23} />}</div><div className="min-w-0 flex-1"><h3 className="truncate text-[14px] font-extrabold text-[#16305e]">{seller.businessName}</h3><span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#e8f8f0] px-2 py-1 text-[9px] font-black uppercase tracking-wide text-[#16804d]"><CheckCircle2 size={11} /> OGas verified</span></div></div><p className="mt-4 min-h-10 text-[11px] leading-5 text-slate-500"><MapPin size={12} className="mr-1 inline" />{seller.address || seller.city || 'Location shown on shop page'}{distance ? ' · ' + distance : ''}</p><div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-4"><div><p className="text-[10px] font-semibold text-slate-400">CURRENT LISTED PRICE</p><p className="mt-1 text-[23px] font-black tracking-tight text-[#16305e]">₦{Number(seller.pricePerKg).toLocaleString('en-NG')}<span className="ml-1 text-[11px] font-bold text-slate-400">/ kg</span></p></div><Link href={'/buy/' + seller.id} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[#16305e] px-4 text-[11px] font-extrabold text-white hover:bg-[#214477]">{hasFilled ? 'Refill now' : 'View shop'} <ArrowUpRight size={14} /></Link></div></article>; })}</div><div className="mt-7 text-center"><Link href="/shops" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 text-[12px] font-extrabold text-[#16305e] hover:border-[#12a5b0]">See all seller listings <ArrowRight size={15} /></Link></div></>}
        </div></section>

        <section id="how-it-works" className="bg-white py-16 sm:py-20"><div className="mx-auto max-w-6xl px-4 sm:px-6"><div className="mx-auto max-w-[620px] text-center"><p className="text-[11px] font-black uppercase tracking-[.18em] text-[#0c999f]">How OGas works</p><h2 className="mt-3 text-[31px] font-black tracking-[-.035em] text-[#16305e] sm:text-[40px]">From finding gas to knowing what arrived.</h2><p className="mt-3 text-[14px] leading-7 text-slate-500">A straightforward digital journey that connects customers with independent LPG businesses.</p></div><div className="mt-10 grid gap-5 md:grid-cols-3"><div className="rounded-2xl border border-slate-200 bg-[#f9fbfd] p-6"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8f8f6] text-[#10999e]"><Search size={23} /></span><p className="mt-5 text-[10px] font-black uppercase tracking-[.15em] text-[#0c999f]">01 · Discover</p><h3 className="mt-2 text-[18px] font-black text-[#16305e]">Choose a seller</h3><p className="mt-2 text-[13px] leading-6 text-slate-500">Compare participating sellers and their listed per-kg prices. Check the shop page for current stock and fulfilment options.</p></div><div className="rounded-2xl border border-slate-200 bg-[#f9fbfd] p-6"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8f8f6] text-[#10999e]"><Truck size={23} /></span><p className="mt-5 text-[10px] font-black uppercase tracking-[.15em] text-[#0c999f]">02 · Order</p><h3 className="mt-2 text-[18px] font-black text-[#16305e]">Select pickup or delivery</h3><p className="mt-2 text-[13px] leading-6 text-slate-500">Place your order with the seller and follow its progress in your OGas account.</p></div><div className="rounded-2xl border border-slate-200 bg-[#f9fbfd] p-6"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8f8f6] text-[#10999e]"><Scale size={23} /></span><p className="mt-5 text-[10px] font-black uppercase tracking-[.15em] text-[#0c999f]">03 · Confirm</p><h3 className="mt-2 text-[18px] font-black text-[#16305e]">Check the delivered weight</h3><p className="mt-2 text-[13px] leading-6 text-slate-500">The seller records the weight delivered. For eligible online payments, follow the in-app confirmation and payment-protection steps.</p></div></div><div className="mt-8 rounded-2xl border border-[#ccefed] bg-[#effaf9] p-5 sm:flex sm:items-center sm:justify-between sm:gap-6"><div><p className="text-[14px] font-extrabold text-[#16305e]">Need help working out how much gas to buy?</p><p className="mt-1 text-[12px] text-slate-500">Use the refill calculator or ask OGas AI before placing your order.</p></div><div className="mt-4 flex flex-wrap gap-2 sm:mt-0"><Link href="/calculator" className="rounded-xl bg-white px-4 py-3 text-[11px] font-extrabold text-[#16305e] shadow-sm">Gas calculator</Link><Link href="/assistant" className="rounded-xl bg-[#16305e] px-4 py-3 text-[11px] font-extrabold text-white">Ask OGas AI</Link></div></div></div></section>

        <section className="bg-[#102b52] py-16 text-white sm:py-20"><div className="mx-auto grid max-w-6xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_auto]"><div className="max-w-[700px]"><p className="text-[11px] font-black uppercase tracking-[.18em] text-[#42d4c8]">For LPG businesses</p><h2 className="mt-3 text-[31px] font-black tracking-[-.035em] sm:text-[42px]">Your gas business deserves to be easier to find.</h2><p className="mt-4 text-[14px] leading-7 text-blue-100/80">Create a digital storefront, publish your current price and availability, and manage customer orders from one seller workspace. Registration is free; businesses are reviewed before going live.</p></div><div className="flex flex-col gap-3 sm:flex-row lg:flex-col"><Link href="/sell" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#18b6b5] px-6 text-[12px] font-extrabold text-white">List your business <ArrowRight size={15} /></Link><Link href="/partners" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/25 px-6 text-[12px] font-bold text-white">Explore partnerships <ArrowUpRight size={15} /></Link></div></div></section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><SafetyTips /></section>
        <footer className="border-t border-slate-200 bg-white py-8"><div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div className="flex items-center gap-3"><img src="/ogas-icon.svg" alt="" className="h-9 w-9 rounded-xl" /><div><p className="text-[14px] font-black text-[#16305e]">OGas</p><p className="text-[10px] text-slate-400">The digital marketplace for LPG.</p></div></div><div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-semibold text-slate-500"><Link href="/about">About</Link><Link href="/shops">Find gas</Link><Link href="/sell">For sellers</Link><Link href="/partners">Partners</Link><Link href="/contact">Contact</Link></div><a href="https://wa.me/2349133110237" target="_blank" rel="noreferrer" className="text-[11px] font-bold text-[#0c999f]">Chat with OGas support</a></div></footer>
      </main>
    </div>
  );
}
