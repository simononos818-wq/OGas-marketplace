'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ClipboardList, Flame, HelpCircle, MapPin, Package, Search, ShoppingBag, Store, Truck, Wallet } from 'lucide-react';
import { useAuthContext } from '@/app/context/AuthContext';
import { useSellers } from '@/app/hooks/useSellers';

type Step = 'home' | 'size' | 'area' | 'results';

const SIZES = ['3kg', '6kg', '12.5kg', '25kg', '50kg'];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeConversational() {
  const { user, userData, loading: authLoading, isSeller } = useAuthContext();
  const { sellers, loading: sellersLoading } = useSellers();
  const [step, setStep] = useState<Step>('home');
  const [draft, setDraft] = useState('');
  const [gasSize, setGasSize] = useState('');
  const [area, setArea] = useState('');
  const [searchArea, setSearchArea] = useState('');
  const [budget, setBudget] = useState<number | null>(null);

  const firstName = String(userData?.name || user?.displayName || '').trim().split(/\s+/)[0];
  const filteredSellers = useMemo(() => {
    const q = searchArea.trim().toLowerCase();
    const list = q
      ? sellers.filter((seller) => [seller.businessName, seller.address, seller.city, seller.state, seller.landmark]
          .filter(Boolean).join(' ').toLowerCase().includes(q))
      : sellers;
    return list.slice(0, 5);
  }, [sellers, searchArea]);

  const startBuying = () => {
    setGasSize('');
    setArea('');
    setBudget(null);
    setStep('size');
  };

  const handleMessage = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const lower = text.toLowerCase();
    setDraft('');

    if (/\b(track|tracking|where is|status of).*(order)?|\border\b/.test(lower)) {
      window.location.href = '/orders';
      return;
    }
    if (/\b(wallet|balance|gas points|rewards)\b/.test(lower)) {
      window.location.href = '/wallet';
      return;
    }
    if (/\b(i sell|want to sell|sell on ogas|i am (a )?seller|seller dashboard|register (my )?(shop|store)|my shop|my store|manage (my )?(shop|store)|walk.?in sale|gas retailer|grow my gas business)\b/.test(lower)) {
      window.location.href = isSeller ? '/seller/dashboard' : '/seller/register';
      return;
    }
    if (/\b(supplier|plant|wholesale|depot|partner|partnership|distributor|delivery partner|equipment|financing partner)\b/.test(lower)) {
      window.location.href = '/partners';
      return;
    }
    if (/\b(help|support|problem|complaint)\b/.test(lower)) {
      window.location.href = '/support';
      return;
    }
    const budgetMatch = text.match(/(?:₦|ngn\s*)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:naira|\b)?/i);
    const hasBudgetIntent = /\b(have|get|buy|afford|worth|budget|how many kg|kg can i get)\b/i.test(lower)
      && /(?:₦|ngn|\bnaira\b|\bhow many kg\b|\bkg can i get\b)/i.test(lower);
    if (hasBudgetIntent && budgetMatch) {
      const amount = Number(budgetMatch[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0) {
        const place = text.match(/\b(?:in|near|at)\s+([a-z][a-z\s-]{1,35})$/i)?.[1]?.trim();
        setBudget(amount);
        setGasSize('');
        setArea(place || '');
        setSearchArea(place || '');
        setStep(place ? 'results' : 'area');
        return;
      }
    }
    if (/\b(buy|gas|refill|cylinder|shop|seller|find a seller|find sellers|nearby seller)\b/.test(lower)) {
      const size = text.match(/\b(\d+(?:\.\d+)?)\s*(?:kg|kilo)/i)?.[1];
      const place = text.match(/\b(?:in|near|at)\s+([a-z][a-z\s-]{1,35})$/i)?.[1]?.trim();
      setBudget(null);
      setGasSize(size ? size + 'kg' : '');
      setArea(place || '');
      setStep(size ? (place ? 'results' : 'area') : 'size');
      setSearchArea(place || '');
      return;
    }
    setStep('home');
  };

  const findSellers = () => {
    setSearchArea(area);
    setStep('results');
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] bg-[#f4f6f8] px-4 pb-8 pt-5 text-[#16305e]">
      <header className="mb-5 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f28c28]">
          <Flame size={25} color="#16305e" fill="#16305e" />
        </div>
        <div>
          <div className="text-lg font-black leading-tight">OGas</div>
          <div className="text-[10px] font-bold tracking-[0.16em] text-[#718096]">SAFE GAS. BIGGER OPPORTUNITIES.</div>
        </div>
        <Link href="/profile" className="ml-auto rounded-xl bg-white px-3 py-2 text-xs font-bold shadow-sm">
          {authLoading ? 'Welcome' : user ? 'My account' : 'Sign in'}
        </Link>
      </header>

      <section className="rounded-[28px] bg-gradient-to-br from-[#102b46] via-[#16305e] to-[#245089] p-5 text-white shadow-lg">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-[#9ee9e2]">
          <Flame size={14} /> YOUR LPG MARKETPLACE
        </div>
        <h1 className="text-[28px] font-black leading-tight">{greeting()}{firstName ? ', ' + firstName : ''}.</h1>
        <p className="mt-2 text-lg font-bold text-white">What would you like to do with OGas today?</p>
        <p className="mt-2 text-sm leading-relaxed text-[#d3dfed]">Just tell us what you need. You can type a message or choose an action below.</p>
      </section>

      <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm" aria-live="polite">
        <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">
          <ShoppingBag size={15} /> Your OGas assistant
        </div>

        {step === 'home' && (
          <>
            <div className="max-w-[96%] rounded-2xl rounded-tl-sm bg-[#eef5f8] p-3.5 text-sm leading-relaxed text-[#263b5a]">
              Hello{firstName ? ' ' + firstName : ''}! I can help you buy gas, find a seller, follow an order or manage your gas business. What shall we do?
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={startBuying} className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-left text-sm font-bold"><Flame className="shrink-0 text-[#0a7f88]" size={20}/> Buy cooking gas</button>
              <Link href="/shops" className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-sm font-bold"><Search className="shrink-0 text-[#0a7f88]" size={20}/> Find a seller</Link>
              <Link href="/orders" className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-sm font-bold"><ClipboardList className="shrink-0 text-[#0a7f88]" size={20}/> Track my order</Link>
              <Link href={isSeller ? '/seller/dashboard' : '/seller/register'} className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-sm font-bold"><Store className="shrink-0 text-[#0a7f88]" size={20}/> {isSeller ? 'Manage my shop' : 'I sell cooking gas'}</Link>
              <Link href="/wallet" className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-sm font-bold"><Wallet className="shrink-0 text-[#0a7f88]" size={20}/> My wallet</Link>
              <Link href="/support" className="flex min-h-[66px] items-center gap-2 rounded-2xl border border-[#d8e5ed] p-3 text-sm font-bold"><HelpCircle className="shrink-0 text-[#0a7f88]" size={20}/> Get help</Link>
            </div>
          </>
        )}

        {step === 'size' && (
          <>
            <div className="rounded-2xl bg-[#eef5f8] p-3.5 text-sm">Of course. What size of cooking gas do you need?</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {SIZES.map((size) => <button key={size} onClick={() => { setGasSize(size); setStep('area'); }} className="rounded-full border border-[#b8dadd] px-4 py-2.5 text-sm font-bold text-[#0a7f88]">{size}</button>)}
            </div>
          </>
        )}

        {step === 'area' && (
          <>
            <div className="rounded-2xl bg-[#eef5f8] p-3.5 text-sm">{budget ? `You have ₦${budget.toLocaleString()}. Which area should I check for current seller prices?` : `Where should we find a seller for your ${gasSize || 'cooking gas'}?`}</div>
            <form onSubmit={(e) => { e.preventDefault(); findSellers(); }} className="mt-3">
              <label htmlFor="ogas-area" className="mb-1 block text-xs font-bold text-[#64748b]">Town or area</label>
              <input id="ogas-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Ughelli, Warri, Lagos" className="w-full rounded-xl border border-[#c9d6e8] bg-[#f8fafc] px-3 py-3 text-base outline-none focus:border-[#0a7f88]"/>
              <button type="submit" disabled={!area.trim()} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0a7f88] px-4 text-sm font-extrabold text-white disabled:opacity-40">Find sellers <ArrowRight size={16}/></button>
            </form>
          </>
        )}

        {step === 'results' && (
          <>
            <div className="rounded-2xl bg-[#eef5f8] p-3.5 text-sm">{budget ? `I’m checking what ₦${budget.toLocaleString()} can buy from sellers${searchArea ? ' around ' + searchArea : ''}. These are estimates from each seller’s listed price, before delivery.` : `I’m looking for ${gasSize || 'cooking gas'} sellers${searchArea ? ' around ' + searchArea : ''}. Choose a shop to continue your order.`}</div>
            {sellersLoading ? <p className="py-5 text-center text-sm text-[#64748b]">Loading verified shops…</p> : filteredSellers.length ? (
              <div className="mt-3 space-y-2">
                {filteredSellers.map((seller) => <article key={seller.id} className="rounded-2xl border border-[#e5eaf0] p-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-extrabold">{seller.businessName}</p><p className="mt-1 flex items-center gap-1 text-xs text-[#64748b]"><MapPin size={12}/>{seller.address || seller.city || seller.state || 'Location not listed'}</p></div>{seller.pricePerKg ? <div className="shrink-0 text-right"><p className="text-sm font-black">₦{Number(seller.pricePerKg).toLocaleString()}<span className="block text-[10px] font-medium text-[#64748b]">per kg</span></p>{budget && Number(seller.pricePerKg) > 0 ? <p className="mt-1 text-xs font-extrabold text-[#0a7f88]">About {(budget / Number(seller.pricePerKg)).toFixed(2)}kg</p> : null}</div> : budget ? <p className="shrink-0 text-xs font-bold text-[#64748b]">Price not listed</p> : null}</div>
                  <Link href={'/buy/' + seller.id} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-3 text-xs font-extrabold text-white">Continue to shop <ArrowRight size={14}/></Link>
                </article>)}
              </div>
            ) : (
              <div className="mt-3 rounded-2xl bg-[#fff7e8] p-3 text-sm text-[#76521a]">I couldn't find a listed shop matching that area. Try another town or browse all sellers.</div>
            )}
            <div className="mt-3 flex gap-2">
              <button onClick={() => setStep('area')} className="min-h-10 flex-1 rounded-xl border border-[#c9d6e8] text-xs font-bold">Change area</button>
              <Link href="/shops" className="min-h-10 flex flex-1 items-center justify-center rounded-xl bg-[#e6f7f8] text-xs font-bold text-[#0a7f88]">Browse all shops</Link>
            </div>
          </>
        )}

        <form onSubmit={handleMessage} className="mt-4">
          <label htmlFor="ogas-home-message" className="mb-1 block text-xs font-bold text-[#64748b]">Or type what you want to do</label>
          <div className="flex items-center gap-2 rounded-2xl border-2 border-[#b8dadd] bg-[#f8fafc] p-2 focus-within:border-[#0a7f88]">
            <input id="ogas-home-message" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. I have ₦9,500. How many kg can I get?" className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-base text-[#16305e] outline-none placeholder:text-[#94a3b8]"/>
            <button type="submit" disabled={!draft.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0a7f88] text-white disabled:opacity-40" aria-label="Send"><ArrowRight size={19}/></button>
          </div>
          <p className="mt-2 text-[10px] text-[#64748b]">Ask in your own words. Budget estimates use each seller’s listed price and exclude delivery; final availability and charges are confirmed by the seller.</p>
        </form>
      </section>

      <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <p className="text-xs font-extrabold text-[#16305e]">Also on OGas</p>
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <Link href="/partners" className="flex items-center gap-2 text-[#0a7f88]"><Truck size={16}/> LPG plants & suppliers</Link>
          <Link href="/orders" className="flex items-center gap-2 text-[#0a7f88]"><Package size={16}/> My orders</Link>
        </div>
      </section>
      <footer className="pt-5 text-center text-[10px] text-[#64748b]">OGas — Safe Gas. Bigger Opportunities.</footer>
    </div>
  );
}
