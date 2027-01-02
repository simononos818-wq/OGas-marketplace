'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Flame, MapPin, MessageCircle, Navigation, Send, ShieldCheck, Sparkles, Store, Truck, Loader2, Mic, MicOff, Volume2 } from 'lucide-react';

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

type Audience = 'buyer' | 'seller' | 'supplier' | 'help' | null;

type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<SpeechRecognitionAlternativeLike>>;
};
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const QUICK_REQUESTS = [
  'I need 6kg of cooking gas',
  'Find gas sellers near me',
  'I need 12.5kg in Ughelli',
];

export default function HomeConversational() {
  const [audience, setAudience] = useState<Audience>('buyer');
  const [message, setMessage] = useState('');
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState('Add my location for closer matches');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState('');
  const [notice, setNotice] = useState('');
  const [matches, setMatches] = useState<SellerMatch[]>([]);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const speechWindow = window as SpeechWindow;
    setVoiceSupported(Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setError('Voice typing is not supported in this browser. You can continue typing your message.');
      return;
    }

    const recognition = new Recognition();
    recognition.lang = 'en-NG';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) setMessage((current) => [current.trim(), transcript].filter(Boolean).join(' ').slice(0, 500));
    };
    recognition.onerror = (event) => {
      setListening(false);
      setError(event.error === 'not-allowed'
        ? 'Microphone permission was blocked. Allow microphone access in your browser settings or type your message.'
        : 'I could not hear that clearly. Please try again or type your message.');
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setError('The microphone could not start. Please try again or type your message.');
    }
  };

  const readAnswerAloud = () => {
    if (!answer || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.lang = 'en-NG';
    window.speechSynthesis.speak(utterance);
  };

  const chooseAudience = (choice: Audience) => {
    setAudience(choice);
    setAnswer('');
    setNotice('');
    setMatches([]);
    setError('');
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationLabel('Location is unavailable. You can enter your town instead.');
      return;
    }
    setLocationLabel('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocationLabel('Location added — used to find nearby sellers');
      },
      () => setLocationLabel('Location unavailable. You can enter your town or area.'),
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
      if (!response.ok || !data.success) throw new Error(data.message || 'I could not complete that request. Please try again.');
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
      <header className="mb-5 flex items-center gap-3">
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
          <Sparkles size={14} /> YOUR LPG MARKETPLACE
        </div>
        <h1 className="max-w-[390px] text-[29px] font-black leading-[1.12]">Hello. What do you need today?</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#d3dfed]">Talk to OGas in your own words. Ask for gas, find a nearby seller or get help with your gas business.</p>
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-3">
          <MessageCircle size={18} className="shrink-0 text-[#9ee9e2]" />
          <p className="text-xs leading-relaxed text-[#e4edf7]">You don't need to know how to use a marketplace. Just tell us what you want.</p>
        </div>
      </section>

      {audience === 'buyer' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm" aria-live="polite">
          <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]"><Sparkles size={15} /> Talk to OGas</div>
          <div className="max-w-[96%] rounded-2xl rounded-tl-sm bg-[#eef5f8] p-3.5 text-sm leading-relaxed text-[#263b5a]">Welcome! What cooking gas do you need? You can type it the way you would tell a person.</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK_REQUESTS.map((item) => <button key={item} type="button" onClick={() => setMessage(item)} className="min-h-10 rounded-full border border-[#c9d6e8] px-3 py-2 text-left text-xs font-bold text-[#16305e]">{item}</button>)}
          </div>
          <form onSubmit={askOGas} className="mt-3">
            <label htmlFor="ogas-home-question" className="sr-only">Tell OGas what you need</label>
            <div className="flex items-end gap-2 rounded-2xl border-2 border-[#b8dadd] bg-[#f8fafc] p-2 focus-within:border-[#0a7f88]">
              <textarea id="ogas-home-question" value={message} onChange={(event) => setMessage(event.target.value.slice(0, 500))} rows={2} maxLength={500} placeholder="For example: I want to buy 12.5kg of gas…" className="min-h-[54px] flex-1 resize-none bg-transparent px-2 py-2 text-base text-[#16305e] outline-none placeholder:text-[#94a3b8]" />
              <button type="button" onClick={toggleVoiceInput} disabled={!voiceSupported || loading} aria-label={listening ? 'Stop voice typing' : 'Start voice typing'} title={voiceSupported ? (listening ? 'Stop voice typing' : 'Speak your message') : 'Voice typing is not supported in this browser'} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${listening ? 'border-red-300 bg-red-50 text-red-600' : 'border-[#c9d6e8] bg-white text-[#0a7f88]'} disabled:opacity-40`}>{listening ? <MicOff size={18} /> : <Mic size={18} />}</button>
              <button type="submit" disabled={loading || message.trim().length < 2} aria-label="Send message to OGas" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0a7f88] text-white disabled:opacity-50">{loading ? <Loader2 size={19} className="animate-spin" /> : <Send size={18} />}</button>
            </div>
          </form>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-[#64748b]">{listening ? 'Listening… speak naturally.' : voiceSupported ? 'Type or use your microphone. Both work.' : 'Type your message. Voice typing is unavailable in this browser.'}</p>
            {listening && <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" aria-label="Microphone active" />}
          </div>
          <button type="button" onClick={useMyLocation} className="mt-3 flex min-h-10 items-center gap-2 text-xs font-bold text-[#0a7f88]"><Navigation size={15} />{locationLabel}</button>
          {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          {notice && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">{notice}</p>}
          {answer && <div className="mt-3 rounded-2xl border-l-4 border-[#12a5b0] bg-[#f8fafc] p-3.5"><p className="text-sm leading-relaxed text-[#263b5a]">{answer}</p><button type="button" onClick={readAnswerAloud} className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg bg-white px-3 text-xs font-bold text-[#0a7f88]"><Volume2 size={15} /> Listen to reply</button></div>}
          {matches.length > 0 && <div className="mt-4 space-y-3"><h2 className="text-sm font-extrabold">Seller matches</h2>{matches.map((seller) => <article key={seller.id} className="rounded-2xl border border-[#e5eaf0] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="flex items-center gap-1.5 text-sm font-extrabold"><ShieldCheck size={16} className="shrink-0 text-green-600" />{seller.businessName}</div><p className="mt-1 flex items-center gap-1 text-xs text-[#64748b]"><MapPin size={12} />{seller.area}</p></div><div className="shrink-0 text-right text-sm font-black">₦{seller.pricePerKg.toLocaleString()}<span className="block text-[10px] font-medium text-[#64748b]">per kg</span></div></div><Link href={'/buy/' + seller.id} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-3 text-xs font-extrabold text-white">View shop and order <ArrowRight size={14} /></Link></article>)}</div>}
        </section>
      )}

      <section className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => chooseAudience('seller')} className="flex min-h-[76px] items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6f7f8] text-[#0a7f88]"><Store size={21} /></span>
          <span><span className="block text-xs font-extrabold">I sell cooking gas</span><span className="mt-1 block text-[10px] text-[#64748b]">Business tools and orders</span></span>
        </button>
        <button type="button" onClick={() => chooseAudience('supplier')} className="flex min-h-[76px] items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf0ff] text-[#4059a8]"><Truck size={21} /></span>
          <span><span className="block text-xs font-extrabold">I supply LPG</span><span className="mt-1 block text-[10px] text-[#64748b]">Connect with retailers</span></span>
        </button>
      </section>

      {audience === 'seller' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">For LPG retailers</p>
          <h2 className="mt-2 text-xl font-black">Run your gas business with OGas.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Manage your shop, record walk-in sales, keep track of orders and make your business easier to discover. Start with the tools available today.</p>
          <div className="mt-4 grid gap-2"><Link href="/seller/dashboard" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white">Open my seller dashboard <ArrowRight size={16} /></Link><Link href="/seller/register" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e6f7f8] px-4 text-sm font-extrabold text-[#0a7f88]">Register my gas shop <Store size={16} /></Link></div>
        </section>
      )}

      {audience === 'supplier' && (
        <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0a7f88]">For LPG plants and suppliers</p>
          <h2 className="mt-2 text-xl font-black">Reach more independent LPG retailers.</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64748b]">OGas connects the supply side of the LPG market with retailers looking for dependable wholesale sources. Talk to our team about listing your plant or working with our marketplace.</p>
          <div className="mt-4 grid gap-2"><Link href="/partners" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-4 text-sm font-extrabold text-white">Explore OGas partnerships <ArrowRight size={16} /></Link><Link href="/support" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e6f7f8] px-4 text-sm font-extrabold text-[#0a7f88]">Contact OGas team <MessageCircle size={16} /></Link></div>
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
        <div className="mt-3 flex justify-center gap-4">
          <Link href="/shops" className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-[#0a7f88] underline">Browse sellers <ArrowRight size={13} /></Link>
          <button type="button" onClick={() => chooseAudience('help')} className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-[#0a7f88] underline">Get help</button>
        </div>
        {audience === 'help' && <Link href="/support" className="mt-2 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#16305e] px-5 text-xs font-extrabold text-white">Contact OGas support</Link>}
      </footer>
    </div>
  );
}
