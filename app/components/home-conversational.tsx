'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Flame, MapPin, MessageCircle, Navigation, Send, ShieldCheck, Sparkles, Store, Truck, Loader2 } from 'lucide-react';

type SellerMatch = {
  id: string;
  businessName: string;
  area: string;
  pricePerKg: number;
  deliveryFee: number;
  distanceKm?: number;
};

type AssistantResult = {
  success: boolean;
  answer?: string;
  message?: string;
  notice?: string;
  recommendations?: SellerMatch[];
};

type Audience = 'buyer' | 'intelligence' | 'seller' | 'sellerJoin' | 'supplier' | 'help' | null;

const QUICK_REQUESTS = [
  'I need 6kg in my area',
  'I need 12.5kg in Ughelli',
  'Show me affordable gas',
];

export default function HomeConversational() {
  const [audience, setAudience] = useState<Audience>(null);
  const [message, setMessage] = useState('');
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState('Add location for closer matches');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState('');
  const [notice, setNotice] = useState('');
  const [matches, setMatches] = useState<SellerMatch[]>([]);
  const [error, setError] = useState('');
  const [leadForm, setLeadForm] = useState({ businessType: 'lpg_plant', businessName: '', contactName: '', phone: '', email: '', location: '', message: '', website: '' });
  const [leadSending, setLeadSending] = useState(false);
  const [leadMessage, setLeadMessage] = useState('');
  const [leadError, setLeadError] = useState('');
  const [sellerInterest, setSellerInterest] = useState({ businessName: '', contactName: '', phone: '', location: '' });
  const [sellerInterestSending, setSellerInterestSending] = useState(false);
  const [sellerInterestMessage, setSellerInterestMessage] = useState('');
  const [sellerInterestError, setSellerInterestError] = useState('');

  const chooseAudience = (choice: Audience) => {
    setAudience(choice);
    setAnswer('');
    setNotice('');
    setMatches([]);
    setError('');
  };

  const submitSellerInterest = async (event: FormEvent) => {
    event.preventDefault();
    if (sellerInterestSending) return;
    setSellerInterestSending(true);
    setSellerInterestError('');
    setSellerInterestMessage('');
    try {
      const response = await fetch('/api/partner-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadType: 'seller_interest', businessType: 'retailer', ...sellerInterest }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'We could not save your details.');
      setSellerInterestMessage('Thank you. OGas has received your seller interest. Continue to full registration when you are ready.');
    } catch (err) {
      setSellerInterestError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSellerInterestSending(false);
    }
  };

  const submitSupplierLead = async (event: FormEvent) => {
    event.preventDefault();
    if (leadSending) return;
    setLeadSending(true);
    setLeadError('');
    setLeadMessage('');
    try {
      const response = await fetch('/api/partner-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadType: 'supplier_partner', ...leadForm }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'We could not submit your details.');
      setLeadMessage(data.message || 'Thank you. The OGas partnerships team will contact you.');
      setLeadForm({ businessType: 'lpg_plant', businessName: '', contactName: '', phone: '', email: '', location: '', message: '', website: '' });
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setLeadSending(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationLabel('Location is unavailable on this device. Enter your town instead.');
      return;
    }
    setLocationLabel('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocationLabel('Location added — used only to find nearby sellers');
      },
      () => setLocationLabel('Location unavailable. You can still enter your town or area.'),
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  const askOGas = async (event: FormEvent) => {
    event.preventDefault();
    if (message.trim().length < 2 || loading) return;
    setLoading(true);
    setError('');
    setAnswer('');
    setNotice('');
    setMatches([]);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ message: message.trim(), location }),
      });
      const data = await response.json() as AssistantResult;
      if (!response.ok || !data.success) throw new Error(data.message || 'I could not complete that search. Please try again.');
      setAnswer(data.answer || 'I have checked the live OGas listings.');
      setNotice(data.notice || '');
      setMatches(data.recommendations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OGas is having trouble responding. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] bg-[#f4f6f8] px-4 pb-8 pt-5 text-[#16305e]">
      <header className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f28c28] shadow-sm">
          <Flame size={25} color="#16305e" fill="#16305e" />
        </div>
        <div>
          <div className="text-lg font-black leading-tight tracking-tight">OGas</div>
          <div className="text-[10px] font-bold tracking-[0.16em] text-[#718096]">SAFE GAS. BIGGER OPPORTUNITIES.</div>
        </div>
        <Link href="/orders" className="ml-auto rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#16305e] shadow-sm">My orders</Link>
      </header>

      <section className="rounded-[28px] bg-gradient-to-br from-[#102b46] via-[#16305e] to-[#245089] p-5 text-white shadow-lg">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-[#9ee9e2]">
          <Sparkles size={14} /> YOUR LPG MARKETPLACE ASSISTANT
        </div>
        <h1 className="max-w-[390px] text-[27px] font-black leading-[1.12]">Hello! What can we help you do today?</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#d3dfed]">Just tell OGas what you need. We'll guide you one step at a time.</p>
        <div className="mt-5 grid gap-2.5">
          <button type="button" onClick={() => chooseAudience('buyer')} className="flex min-h-[72px] items-center gap-3 rounded-2xl bg-white p-3.5 text-left text-[#16305e] shadow-sm transition active:scale-[0.99]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff1df] text-[#d97706]"><Flame size={23} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">I want to buy cooking gas</span><span className="mt-0.5 block text-xs text-[#64748b]">Find sellers, compare prices and order.</span></span>
            <ArrowRight size={18} className="text-[#0a7f88]" />
          </button>
          <button type="button" onClick={() => chooseAudience('seller')} className="flex min-h-[72px] items-center gap-3 rounded-2xl bg-white p-3.5 text-left text-[#16305e] shadow-sm transition active:scale-[0.99]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e6f7f8] text-[#0a7f88]"><Store size={22} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">I sell cooking gas</span><span className="mt-0.5 block text-xs text-[#64748b]">Manage my shop, sales and customers.</span></span>
            <ArrowRight size={18} className="text-[#0a7f88]" />
          </button>
          <button type="button" onClick={() => chooseAudience('sellerJoin')} className="flex min-h-[72px] items-center gap-3 rounded-2xl bg-white p-3.5 text-left text-[#16305e] shadow-sm transition active:scale-[0.99]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff1df] text-[#d97706]"><Store size={22} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">I want to become an OGas seller</span><span className="mt-0.5 block text-xs text-[#64748b]">Register my gas business and get discovered.</span></span>
            <ArrowRight size={18} className="text-[#0a7f88]" />
          </button>
          <button type="button" onClick={() => chooseAudience('supplier')} className="flex min-h-[72px] items-center gap-3 rounded-2xl bg-white p-3.5 text-left text-[#16305e] shadow-sm transition active:scale-[0.99]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#edf0ff] text-[#4059a8]"><Truck size={22} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">I'm an LPG plant or supplier</span><span className="mt-0.5 block text-xs text-[#64748b]">Connect with retailers and grow supply.</span></span>
            <ArrowRight size={18} className="text-[#0a7f88]" />
          </button>
          <button type="button" onClick={() => chooseAudience('intelligence')} className="flex min-h-[72px] items-center gap-3 rounded-2xl bg-white p-3.5 text-left text-[#16305e] shadow-sm transition active:scale-[0.99]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#edf0ff] text-[#4059a8]"><Sparkles size={22} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">I'm an organisation, investor or media</span><span className="mt-0.5 block text-xs text-[#64748b]">Ask how OGas can work with your organisation.</span></span>
            <ArrowRight size={18} className="text-[#0a7f88]" />
          </button>
          <button type="button" onClick={() => chooseAudience('help')} className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-3 text-left text-white">
            <MessageCircle size={20} className="text-[#9ee9e2]" />
            <span className="flex-1"><span className="block text-sm font-bold">I need help</span><span className="block text-xs text-[#d3dfed]">Talk to the OGas support team.</span></span>
            <ArrowRight size={17} />
          </button>
        </div>
      </section>

      {(audience === 'buyer' || audience === 'intelligence') && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm" aria-live="polite">
          <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]"><Sparkles size={15} /> {audience === 'intelligence' ? 'OGas Intelligence' : 'OGas assistant'}</div>
          <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-[#eef5f8] p-3.5 text-sm leading-relaxed text-[#263b5a]">{audience === 'intelligence' ? 'Tell me who you represent and what you want to understand about OGas. I can explain the marketplace, discuss a possible partnership or pilot, and separate what is live from what is still proposed.' : 'Great — tell me how much gas you need and the town or area. I will look for live OGas seller listings.'}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {audience === 'buyer' && QUICK_REQUESTS.map((item) => <button key={item} type="button" onClick={() => setMessage(item)} className="min-h-10 rounded-full border border-[#c9d6e8] px-3 py-2 text-left text-xs font-bold text-[#16305e]">{item}</button>)}
          </div>
          {audience === 'buyer' && <button type="button" onClick={useMyLocation} className="mt-3 flex min-h-10 items-center gap-2 text-xs font-bold text-[#0a7f88]"><Navigation size={15} />{locationLabel}</button>}
          <form onSubmit={askOGas} className="mt-2">
            <label htmlFor="ogas-home-question" className="sr-only">{audience === 'intelligence' ? 'Ask OGas Intelligence' : 'What cooking gas do you need?'}</label>
            <div className="flex items-end gap-2 rounded-2xl border border-[#d9e1ea] bg-[#f8fafc] p-2">
              <textarea id="ogas-home-question" value={message} onChange={(event) => setMessage(event.target.value.slice(0, 500))} rows={2} maxLength={500} placeholder={audience === 'intelligence' ? 'E.g. I represent an LPG regulator. How can OGas support our priorities?' : 'E.g. I need 12.5kg in Ughelli…'} className="min-h-[48px] flex-1 resize-none bg-transparent px-2 py-2 text-base text-[#16305e] outline-none placeholder:text-[#94a3b8]" />
              <button type="submit" disabled={loading || message.trim().length < 2} aria-label="Send request" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0a7f88] text-white disabled:opacity-50">{loading ? <Loader2 size={19} className="animate-spin" /> : <Send size={18} />}</button>
            </div>
          </form>
          {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          {notice && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">{notice}</p>}
          {answer && <div className="mt-3 rounded-2xl border-l-4 border-[#12a5b0] bg-[#f8fafc] p-3.5"><p className="text-sm leading-relaxed text-[#263b5a]">{answer}</p></div>}
          {matches.length > 0 && <div className="mt-4 space-y-3"><h2 className="text-sm font-extrabold">Live seller matches</h2>{matches.map((seller) => <article key={seller.id} className="rounded-2xl border border-[#e5eaf0] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="flex items-center gap-1.5 text-sm font-extrabold"><ShieldCheck size={16} className="shrink-0 text-green-600" />{seller.businessName}</div><p className="mt-1 flex items-center gap-1 text-xs text-[#64748b]"><MapPin size={12} />{seller.area}</p></div><div className="shrink-0 text-right text-sm font-black">₦{seller.pricePerKg.toLocaleString()}<span className="block text-[10px] font-medium text-[#64748b]">per kg</span></div></div><Link href={`/buy/${seller.id}`} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-3 text-xs font-extrabold text-white">View shop and order <ArrowRight size={14} /></Link></article>)}</div>}
          <button type="button" onClick={() => chooseAudience(null)} className="mt-4 min-h-10 text-xs font-bold text-[#64748b] underline">Back to main choices</button>
        </section>
      )}

      {audience === 'sellerJoin' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">Become an OGas seller</p>
          <h2 className="mt-2 text-xl font-black">Bring your gas shop onto OGas.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Leave your details and our team can follow up. You can also proceed straight to full seller registration. Your shop is not verified until OGas completes its checks.</p>
          {sellerInterestMessage ? (
            <div className="mt-4 rounded-2xl bg-[#e8f7f2] p-4 text-sm font-semibold text-[#166534]" role="status">{sellerInterestMessage}</div>
          ) : (
            <form onSubmit={submitSellerInterest} className="mt-4 space-y-3">
              <input required maxLength={120} value={sellerInterest.businessName} onChange={(e) => setSellerInterest({ ...sellerInterest, businessName: e.target.value })} placeholder="Gas shop / business name" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={100} value={sellerInterest.contactName} onChange={(e) => setSellerInterest({ ...sellerInterest, contactName: e.target.value })} placeholder="Your name" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={30} type="tel" value={sellerInterest.phone} onChange={(e) => setSellerInterest({ ...sellerInterest, phone: e.target.value })} placeholder="Phone / WhatsApp number" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={120} value={sellerInterest.location} onChange={(e) => setSellerInterest({ ...sellerInterest, location: e.target.value })} placeholder="Shop location (town, state)" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              {sellerInterestError && <p role="alert" className="text-sm font-semibold text-red-700">{sellerInterestError}</p>}
              <button type="submit" disabled={sellerInterestSending} className="min-h-12 w-full rounded-xl bg-[#0a7f88] px-4 text-sm font-extrabold text-white disabled:opacity-50">{sellerInterestSending ? 'Sending…' : 'Ask OGas to contact me'}</button>
            </form>
          )}
          <Link href="/seller/register" className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white">Continue to full seller registration <ArrowRight size={16}/></Link>
          <button type="button" onClick={() => chooseAudience(null)} className="mt-4 min-h-10 text-xs font-bold text-[#64748b] underline">Back to main choices</button>
        </section>
      )}

      {audience === 'seller' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">For LPG retailers</p>
          <h2 className="mt-2 text-xl font-black">Run your gas business with OGas.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Manage your shop, record walk-in sales, keep track of orders and make your business easier to discover. Start with the tools available today.</p>
          <div className="mt-4 grid gap-2"><Link href="/seller/dashboard" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white">Open my seller dashboard <ArrowRight size={16} /></Link><Link href="/seller/register" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e6f7f8] px-4 text-sm font-extrabold text-[#0a7f88]">Register my gas shop <Store size={16} /></Link></div>
          <button type="button" onClick={() => chooseAudience(null)} className="mt-4 min-h-10 text-xs font-bold text-[#64748b] underline">Back to main choices</button>
        </section>
      )}

      {audience === 'supplier' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">Supplier &amp; partner onboarding</p>
          <h2 className="mt-2 text-xl font-black">Let’s build a stronger LPG supply network.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Tell us about your business. Our team will review your enquiry and contact you. Submission does not mean automatic approval or listing.</p>
          {leadMessage ? (
            <div className="mt-4 rounded-2xl bg-[#e8f7f2] p-4 text-sm font-semibold text-[#166534]" role="status">{leadMessage}</div>
          ) : (
            <form onSubmit={submitSupplierLead} className="mt-4 space-y-3">
              <select required value={leadForm.businessType} onChange={(e) => setLeadForm({ ...leadForm, businessType: e.target.value })} className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="lpg_plant">LPG plant</option><option value="depot">Depot</option><option value="distributor">LPG distributor</option><option value="cylinder_supplier">Cylinder supplier</option><option value="logistics">Logistics / delivery partner</option><option value="finance">Finance / lending partner</option><option value="other">Other business partner</option>
              </select>
              <input required maxLength={120} value={leadForm.businessName} onChange={(e) => setLeadForm({ ...leadForm, businessName: e.target.value })} placeholder="Company / business name" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={100} value={leadForm.contactName} onChange={(e) => setLeadForm({ ...leadForm, contactName: e.target.value })} placeholder="Your name" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={30} type="tel" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} placeholder="Phone / WhatsApp number" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input maxLength={160} type="email" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} placeholder="Email (optional)" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <input required maxLength={120} value={leadForm.location} onChange={(e) => setLeadForm({ ...leadForm, location: e.target.value })} placeholder="Business location (town, state)" className="min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm"/>
              <textarea maxLength={1000} rows={3} value={leadForm.message} onChange={(e) => setLeadForm({ ...leadForm, message: e.target.value })} placeholder="What would you like to discuss with OGas? (optional)" className="w-full rounded-xl border border-slate-200 p-3 text-sm"/>
              <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={leadForm.website} onChange={(e) => setLeadForm({ ...leadForm, website: e.target.value })}/></label></div>
              {leadError && <p role="alert" className="text-sm font-semibold text-red-700">{leadError}</p>}
              <button type="submit" disabled={leadSending} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white disabled:opacity-50">{leadSending ? 'Submitting…' : 'Send partnership enquiry'} <ArrowRight size={16}/></button>
            </form>
          )}
          <button type="button" onClick={() => chooseAudience(null)} className="mt-4 min-h-10 text-xs font-bold text-[#64748b] underline">Back to main choices</button>
        </section>
      )}

      {audience === 'help' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <h2 className="text-lg font-black">We're here to help.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Tell our support team what you need help with. Never share your password, PIN or OTP.</p>
          <Link href="/support" className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white"><MessageCircle size={17} /> Open OGas support <ArrowRight size={16} /></Link>
          <button type="button" onClick={() => chooseAudience(null)} className="mt-4 min-h-10 text-xs font-bold text-[#64748b] underline">Back to main choices</button>
        </section>
      )}

      <section className="mt-5 grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm"><ShieldCheck size={19} className="mx-auto text-[#0a7f88]" /><p className="mt-1 text-[11px] font-extrabold">Seller checks</p><p className="text-[10px] text-[#64748b]">Trust matters</p></div>
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm"><Flame size={19} className="mx-auto text-[#d97706]" /><p className="mt-1 text-[11px] font-extrabold">Live prices</p><p className="text-[10px] text-[#64748b]">From listings</p></div>
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm"><MessageCircle size={19} className="mx-auto text-[#0a7f88]" /><p className="mt-1 text-[11px] font-extrabold">Human help</p><p className="text-[10px] text-[#64748b]">When needed</p></div>
      </section>

      <footer className="pb-5 pt-5 text-center">
        <p className="text-xs font-bold text-[#16305e]">OGas — Safe Gas. Bigger Opportunities.</p>
        <p className="mt-1 text-[10px] text-[#64748b]">A simpler way to buy, sell and discover LPG.</p>
        <Link href="/shops" className="mt-3 inline-flex min-h-10 items-center gap-1 text-xs font-bold text-[#0a7f88] underline">Browse all sellers <ArrowRight size={13} /></Link>
      </footer>
    </div>
  );
}
