'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUp, MapPin, Plus, Store, Truck, Wallet } from 'lucide-react';
import { useAuthContext } from '@/app/context/AuthContext';
import { useSellers } from '@/app/hooks/useSellers';

type Message = { id: number; role: 'assistant' | 'user'; text: string; links?: { label: string; href: string }[] };
type Flow = 'idle' | 'area' | 'results';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeConversational() {
  const { user, userData, loading: authLoading, isSeller } = useAuthContext();
  const { sellers, loading: sellersLoading } = useSellers();
  const firstName = String(userData?.name || user?.displayName || '').trim().split(/\\s+/)[0];
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([{
    id: 1,
    role: 'assistant',
    text: 'Welcome to OGas. What would you like to achieve today? You can buy cooking gas, grow your gas business, find suppliers or explore a partnership. Just tell me in your own words.',
  }]);
  const [flow, setFlow] = useState<Flow>('idle');
  const [area, setArea] = useState('');
  const [budget, setBudget] = useState<number | null>(null);
  const [gasSize, setGasSize] = useState('');
  const [searchArea, setSearchArea] = useState('');
  const [nextId, setNextId] = useState(2);

  const matchingSellers = useMemo(() => {
    const q = searchArea.trim().toLowerCase();
    const matches = q
      ? sellers.filter((seller) => [seller.businessName, seller.address, seller.city, seller.state, seller.landmark].filter(Boolean).join(' ').toLowerCase().includes(q))
      : sellers;
    return matches.slice(0, 5);
  }, [sellers, searchArea]);

  const addMessage = (role: Message['role'], text: string, links?: Message['links']) => {
    setMessages((current) => [...current, { id: nextId, role, text, links }]);
    setNextId((id) => id + 1);
  };

  const sendMessage = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    addMessage('user', text);
    setDraft('');
    const lower = text.toLowerCase();

    if (flow === 'area') {
      setArea(text);
      setSearchArea(text);
      setFlow('results');
      addMessage('assistant', budget
        ? `I’ll check the listed sellers around ${text} and estimate what ₦${budget.toLocaleString()} could buy. The estimate uses each seller’s listed price and excludes delivery.`
        : `I’ll look for sellers around ${text}. Here are the available matches.`);
      return;
    }

    if (/\\b(track|tracking|where is|status of|my order|orders)\\b/.test(lower)) {
      addMessage('assistant', 'You can view your orders and check their latest status here.', [{ label: 'Open my orders', href: '/orders' }]);
      return;
    }
    if (/\\b(wallet|balance|gas points|rewards)\\b/.test(lower)) {
      addMessage('assistant', 'Your OGas wallet and Gas Points activity are available in your account.', [{ label: 'Open wallet', href: '/wallet' }]);
      return;
    }
    if (/\\b(i sell|want to sell|sell on ogas|seller|my shop|my store|retailer|register.*shop|manage.*shop|grow.*business)\\b/.test(lower)) {
      addMessage('assistant', isSeller
        ? 'You’re already set up as an OGas seller. Open your business dashboard to manage your shop and marketplace activity.'
        : 'You can bring your LPG retail business onto OGas, create your shop profile and start the seller verification process.',
        [{ label: isSeller ? 'Open seller dashboard' : 'Register my shop', href: isSeller ? '/seller/dashboard' : '/seller/register' }]);
      return;
    }
    if (/\\b(plant|supplier|wholesale|depot|distributor|partnership|partner|equipment|financing|delivery partner)\\b/.test(lower)) {
      addMessage('assistant', 'OGas works with LPG plants, wholesalers, distributors and service partners. Tell us what your organisation supplies or what partnership you have in mind, and our team can take it forward.', [{ label: 'Explore partnerships', href: '/partners' }]);
      return;
    }
    if (/\\b(help|support|problem|complaint)\\b/.test(lower)) {
      addMessage('assistant', 'I can help you reach the OGas support team.', [{ label: 'Contact support', href: '/support' }]);
      return;
    }

    const budgetMatch = text.match(/(?:₦|ngn\\s*)\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)|\\b(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(?:naira)\\b/i);
    const budgetIntent = /\\b(have|get|buy|afford|budget|how many kg|kg can i get|worth)\\b/i.test(lower);
    if (budgetIntent && budgetMatch) {
      const amount = Number((budgetMatch[1] || budgetMatch[2]).replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0) {
        const place = text.match(/\\b(?:in|near|at)\\s+([a-z][a-z\\s-]{1,35})$/i)?.[1]?.trim();
        setBudget(amount);
        setGasSize('');
        setArea(place || '');
        setSearchArea(place || '');
        if (place) {
          setFlow('results');
          addMessage('assistant', `I’ll check sellers around ${place}. I’ll show an estimate using their listed price, before delivery.`);
        } else {
          setFlow('area');
          addMessage('assistant', `You have ₦${amount.toLocaleString()}. Which town or area should I check? I’ll compare the listed prices of available sellers.`);
        }
        return;
      }
    }

    const buyIntent = /\\b(buy|cooking gas|refill|cylinder|find a seller|find sellers|nearby seller)\\b/.test(lower);
    if (buyIntent) {
      const size = text.match(/\\b(\\d+(?:\\.\\d+)?)\\s*(?:kg|kilo)\\b/i)?.[1];
      const place = text.match(/\\b(?:in|near|at)\\s+([a-z][a-z\\s-]{1,35})$/i)?.[1]?.trim();
      setBudget(null);
      setGasSize(size ? size + 'kg' : '');
      setArea(place || '');
      setSearchArea(place || '');
      if (place) {
        setFlow('results');
        addMessage('assistant', `I’ll look for verified sellers around ${place}${size ? ' for your ' + size + 'kg refill' : ''}.`);
      } else {
        setFlow('area');
        addMessage('assistant', size ? `Where should I find a seller for your ${size}kg refill?` : 'Sure. Which town or area should I search for available cooking-gas sellers?');
      }
      return;
    }

    addMessage('assistant', 'I can help with buying gas, finding a seller, checking an order, managing a seller shop or connecting a plant or supplier. What are you trying to get done?');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    sendMessage(draft);
  };

  const resetConversation = () => {
    setMessages([{ id: nextId, role: 'assistant', text: 'No problem. What would you like to do next?' }]);
    setNextId((id) => id + 1);
    setFlow('idle');
    setBudget(null);
    setGasSize('');
    setArea('');
    setSearchArea('');
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col bg-white text-[#172b4d]">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-100 bg-white/95 px-4 py-3 backdrop-blur">
        <Image src="/ogas-logo.svg" alt="OGas logo" width={48} height={48} priority className="h-11 w-11 shrink-0 object-contain" />
        <div className="min-w-0">
          <div className="text-base font-black leading-tight">OGas</div>
          <div className="text-[10px] font-bold tracking-[0.14em] text-slate-500">SAFE GAS. BIGGER OPPORTUNITIES.</div>
        </div>
        <Link href="/profile" className="ml-auto rounded-full border border-slate-200 px-3 py-2 text-xs font-semibold">
          {authLoading ? 'Account' : user ? 'My account' : 'Sign in'}
        </Link>
      </header>

      <section className="flex-1 px-4 pb-6 pt-6">
        <div className="mb-6">
          <p className="text-sm font-semibold text-[#0a7f88]">{greeting()}{firstName ? ', ' + firstName : ''}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#172b4d]">How can we help?</h1>
          <p className="mt-1 text-sm text-slate-500">One conversation for your gas needs and your business.</p>
        </div>

        <div className="space-y-5" aria-live="polite">
          {messages.map((message) => (
            <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div className={message.role === 'user'
                ? 'max-w-[88%] rounded-3xl rounded-br-md bg-[#16305e] px-4 py-3 text-sm leading-relaxed text-white'
                : 'max-w-[94%] rounded-3xl rounded-tl-md bg-[#f3f6f9] px-4 py-3 text-sm leading-relaxed text-[#24364f]'}>
                {message.text}
                {message.links?.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {message.links.map((link) => <Link key={link.href} href={link.href} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-[#0a7f88] shadow-sm ring-1 ring-slate-200">{link.label}<span aria-hidden="true">→</span></Link>)}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {flow === 'results' && (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Seller matches {searchArea ? '· ' + searchArea : ''}</p>
              <Link href="/shops" className="text-xs font-bold text-[#0a7f88]">All sellers</Link>
            </div>
            {sellersLoading ? <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Finding available shops…</p> : matchingSellers.length ? matchingSellers.map((seller) => (
              <article key={seller.id} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold">{seller.businessName}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12}/>{seller.address || seller.city || seller.state || 'Location not listed'}</p>
                  </div>
                  {seller.pricePerKg ? <p className="shrink-0 text-right text-sm font-bold">₦{Number(seller.pricePerKg).toLocaleString()}<span className="block text-[10px] font-normal text-slate-500">per kg</span>{budget && Number(seller.pricePerKg) > 0 ? <span className="mt-1 block text-xs font-bold text-[#0a7f88]">≈ {(budget / Number(seller.pricePerKg)).toFixed(2)}kg</span> : null}</p> : <span className="text-xs text-slate-500">Price not listed</span>}
                </div>
                <Link href={'/buy/' + seller.id} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-[#16305e] text-xs font-bold text-white">View shop and order</Link>
              </article>
            )) : <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">No matching listed shops found for that area. Try another area or browse all sellers.</div>}
            {budget ? <p className="text-[11px] leading-relaxed text-slate-500">Estimates are based on seller-listed prices, exclude delivery and are not a confirmed quote. Confirm availability and final charges with the seller.</p> : null}
            <button onClick={resetConversation} className="text-xs font-semibold text-[#0a7f88]">Start a new conversation</button>
          </div>
        )}
      </section>

      <footer className="sticky bottom-0 border-t border-slate-100 bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <form onSubmit={handleSubmit} className="mx-auto flex max-w-[720px] items-end gap-2 rounded-[26px] border border-slate-300 bg-[#f8fafc] p-2 shadow-sm focus-within:border-[#0a7f88] focus-within:ring-2 focus-within:ring-[#0a7f88]/10">
          <button type="button" onClick={resetConversation} aria-label="New conversation" title="New conversation" className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200"><Plus size={20}/></button>
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(draft); } }} rows={1} placeholder="Message OGas…" className="max-h-32 min-h-10 flex-1 resize-y bg-transparent px-1 py-2.5 text-[15px] leading-5 outline-none placeholder:text-slate-400" aria-label="Message OGas" />
          <button type="submit" disabled={!draft.trim()} aria-label="Send message" className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16305e] text-white disabled:opacity-35"><ArrowUp size={19}/></button>
        </form>
        <div className="mx-auto mt-2 flex max-w-[720px] items-center justify-center gap-4 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1"><Store size={11}/> Buyers & sellers</span>
          <span className="inline-flex items-center gap-1"><Truck size={11}/> Plants & partners</span>
          <span className="inline-flex items-center gap-1"><Wallet size={11}/> Orders & wallet</span>
        </div>
      </footer>
    </main>
  );
}
