'use client';

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Loader2, MapPin, MessageCircle, Navigation, Send, ShieldCheck, Sparkles, Plus, Bot, User } from 'lucide-react';
import { whatsappLink } from '@/lib/contact';

type Seller = {
  id: string;
  businessName: string;
  area: string;
  pricePerKg: number;
  deliveryFee: number;
  distanceKm?: number;
};
type AssistantAction = { label: string; href: string };
type AssistantResponse = {
  success: boolean;
  mode?: 'safety' | 'guide' | 'live-data' | 'ai-live-data' | 'bulk-intake' | 'guided-shopping';
  answer?: string;
  actions?: AssistantAction[];
  recommendations?: Seller[];
  notice?: string;
  quickReplies?: string[];
  message?: string;
};
type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: AssistantResponse;
};

const PROMPTS = [
  'I need 12.5kg cooking gas',
  'Find affordable sellers near me',
  'How do I place my first order?',
  'I need 2 tonnes of LPG for my plant',
];
const SUPPORT_LINK = whatsappLink('Hello OGas support, I need help with the OGas AI assistant.');

export default function AssistantClient() {
  const [draft, setDraft] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState('Add location for closer matches');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const initialQuery = new URLSearchParams(window.location.search).get('q');
    if (initialQuery) setDraft(initialQuery.slice(0, 500));
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('Location is not supported on this device');
      return;
    }
    setLocationStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocationStatus('Location added — used only for seller matching');
      },
      () => setLocationStatus('Location unavailable. You can still ask by town or area.'),
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  const ask = async (event?: FormEvent, suggestedQuestion?: string) => {
    event?.preventDefault();
    const question = (suggestedQuestion ?? draft).trim();
    if (question.length < 2 || loading) return;
    const previous = messages.slice(-8).map(({ role, text }) => ({ role, text }));
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', text: question };
    setMessages((current) => [...current, userMessage]);
    setDraft('');
    setLoading(true);
    setError('');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({ message: question, history: previous, location: coords }),
      });
      const data = await response.json() as AssistantResponse;
      if (!response.ok || !data.success) throw new Error(data.message || 'Please try again.');
      setMessages((current) => [...current, {
        id: crypto.randomUUID(), role: 'assistant',
        text: data.answer || 'I could not prepare an answer. Please try again.',
        response: data,
      }]);
    } catch (err: any) {
      const timedOut = err?.name === 'AbortError';
      setError(timedOut
        ? 'OGas AI took too long to answer. Please try again.'
        : err?.message || 'OGas AI is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void ask();
    }
  };

  const startNewChat = () => {
    abortRef.current?.abort();
    setMessages([]);
    setDraft('');
    setError('');
    setLoading(false);
    inputRef.current?.focus();
  };

  return (
    <div className="ogas-chat-thread flex min-h-dvh flex-col bg-[#f4f6f8] text-[#16305e]" style={{ maxWidth: 480, margin: '0 auto', height: '100dvh' }}>
      <header className="z-10 shrink-0 px-4 pb-4 pt-4 text-white shadow-md" style={{ background: 'linear-gradient(135deg, #16305e, #1e4078)' }}>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15"><Sparkles size={21} className="text-[#2dd4c2]" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-black">OGas AI</div>
            <div className="text-[10px] text-[#c9d6e8]">Your LPG shopping and sourcing assistant</div>
          </div>
          <button type="button" onClick={startNewChat} aria-label="Start a new conversation" className="flex min-h-10 items-center gap-1.5 rounded-xl bg-white/12 px-3 text-[11px] font-bold text-white">
            <Plus size={15} /> New chat
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <Link href="/" className="text-[11px] font-bold text-[#2dd4c2]">← OGas marketplace</Link>
          <span className="flex items-center gap-1 text-[10px] text-[#c9d6e8]"><span className="h-1.5 w-1.5 rounded-full bg-[#2dd4c2]" /> Live marketplace data when available</span>
        </div>
      </header>

      <main ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="mx-auto mt-5 max-w-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#dff5f2] text-[#087f79]"><Bot size={28} /></div>
            <h1 className="mt-4 text-center text-[23px] font-black">Hello! I’m OGas AI.</h1>
            <p className="mx-auto mt-2 max-w-[320px] text-center text-[13px] leading-relaxed text-[#5b6574]">Tell me what you need in your own words. I can help find cooking gas sellers, estimate refill costs, explain how OGas works, or register a bulk LPG sourcing request.</p>
            <div className="mt-5 grid gap-2">
              {PROMPTS.map((prompt) => (
                <button key={prompt} type="button" disabled={loading} onClick={() => setDraft(prompt)} className="flex min-h-12 items-center justify-between rounded-2xl border border-[#dce4ed] bg-white px-4 py-3 text-left text-[12px] font-bold shadow-sm disabled:opacity-50">
                  {prompt}<ArrowRight size={15} className="shrink-0 text-[#0a7f88]" />
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`flex items-start gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.role === 'assistant' && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#dff5f2] text-[#087f79]"><Sparkles size={16} /></div>}
            <div className={`min-w-0 max-w-[88%] rounded-2xl px-4 py-3 shadow-sm ${message.role === 'user' ? 'rounded-br-md bg-[#16305e] text-white' : 'rounded-bl-md border border-[#e8edf2] bg-white text-[#263b5a]'}`}>
              <div className={`mb-1 flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-wider ${message.role === 'user' ? 'text-white/65' : 'text-[#0a7f88]'}`}>
                {message.role === 'user' ? <><User size={11} /> You</> : <><Sparkles size={11} /> OGas AI</>}
              </div>
              <p className="whitespace-pre-wrap text-[13px] leading-[1.65]">{message.text}</p>
              {message.response?.notice && <p className="mt-3 rounded-xl bg-[#fff8e8] p-2.5 text-[11px] leading-relaxed text-[#765500]">{message.response.notice}</p>}
              {message.response?.quickReplies && message.response.quickReplies.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.response.quickReplies.map((reply) => (
                    <button key={reply} type="button" disabled={loading} onClick={() => void ask(undefined, reply)} className="min-h-10 rounded-full border border-[#0a8d85] bg-[#e9f8f6] px-4 text-[12px] font-extrabold text-[#087f79] disabled:opacity-50">
                      {reply}
                    </button>
                  ))}
                </div>
              )}
              {message.response?.actions && message.response.actions.length > 0 && (
                <div className="mt-3 grid gap-2">
                  {message.response.actions.map((action) => (
                    <Link key={action.href} href={action.href} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16305e] px-3 text-[11px] font-extrabold text-white">
                      {action.label}<ArrowRight size={14} />
                    </Link>
                  ))}
                </div>
              )}
              {message.response?.recommendations && message.response.recommendations.length > 0 && (
                <div className="mt-3 space-y-2">
                  {message.response.recommendations.map((seller) => (
                    <article key={seller.id} className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[12px] font-extrabold"><ShieldCheck size={14} className="shrink-0 text-[#0a9b60]" />{seller.businessName}</div>
                          <p className="mt-1 flex items-start gap-1 text-[10px] text-[#657184]"><MapPin size={11} className="mt-0.5 shrink-0" />{seller.area}</p>
                          <p className="mt-1 text-[10px] text-[#657184]">{seller.distanceKm != null ? `${seller.distanceKm < 1 ? `${Math.round(seller.distanceKm * 1000)}m` : `${seller.distanceKm.toFixed(1)}km`} away · ` : ''}{seller.deliveryFee > 0 ? `Delivery from ₦${seller.deliveryFee.toLocaleString()}` : 'Delivery fee confirmed at checkout'}</p>
                        </div>
                        <p className="shrink-0 text-right text-[15px] font-black">₦{seller.pricePerKg.toLocaleString()}<span className="block text-[9px] font-semibold text-[#657184]">per kg</span></p>
                      </div>
                      <Link href={`/buy/${seller.id}`} className="mt-3 flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#16305e] px-3 text-[11px] font-extrabold text-white">View shop and order <ArrowRight size={13} /></Link>
                    </article>
                  ))}
                </div>
              )}
            </div>
            {message.role === 'user' && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#16305e] text-white"><User size={15} /></div>}
          </div>
        ))}

        {loading && (
          <div className="flex items-start gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#dff5f2] text-[#087f79]"><Sparkles size={16} /></div>
            <div className="rounded-2xl rounded-bl-md border border-[#e8edf2] bg-white px-4 py-3 text-[12px] text-[#657184] shadow-sm"><span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> OGas AI is thinking…</span></div>
          </div>
        )}
        {error && <div role="alert" className="mx-2 rounded-xl border border-[#f1c5bf] bg-[#fff4f2] p-3 text-[12px] font-semibold text-[#9f2d20]">{error} <a href={SUPPORT_LINK} target="_blank" rel="noreferrer" className="ml-1 underline">Contact support</a></div>}
      </main>

      <footer className="shrink-0 border-t border-[#e4e9ef] bg-white px-3 pb-3 pt-2" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <button type="button" onClick={requestLocation} className="mb-2 flex min-h-8 items-center gap-1.5 px-1 text-left text-[10px] font-semibold text-[#0a7f88]"><Navigation size={13} />{locationStatus}</button>
        <form onSubmit={ask} className="flex items-end gap-2 rounded-2xl border border-[#dce4ed] bg-[#f7f9fb] p-2 focus-within:border-[#12a5b0]">
          <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value.slice(0, 500))} onKeyDown={handleKeyDown} placeholder="Message OGas AI…" rows={1} maxLength={500} aria-label="Message OGas AI" className="max-h-28 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[16px] leading-relaxed text-[#16305e] outline-none placeholder:text-[#8b96a5]" />
          <button type="submit" disabled={loading || draft.trim().length < 2} aria-label="Send message" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#087f79] text-white disabled:opacity-40"><Send size={17} /></button>
        </form>
        <p className="mt-2 text-center text-[9px] text-[#8b96a5]">Never share your password, PIN or OTP with OGas AI. Confirm seller details before payment.</p>
      </footer>
    </div>
  );
}
