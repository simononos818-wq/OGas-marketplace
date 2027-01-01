import { NextRequest, NextResponse } from 'next/server';
import { listPublicSellers, type PublicSeller } from '@/lib/public-sellers';
import { GAS_LOCATIONS, sellersForLocation } from '@/lib/gas-locations';
import { getAssistantGuide } from '@/lib/assistant-guides';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Coordinates = { lat: number; lng: number };
type RankedSeller = PublicSeller & { distanceKm?: number };
type GeminiApiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;
const AI_UNAVAILABLE_NOTICE = 'Gemini is temporarily unavailable. This answer uses live OGas seller data only, without an AI-generated explanation.';
const INTELLIGENCE_SYSTEM_INSTRUCTION = `You are OGas Intelligence, the business, institutional and public-facing assistant for OGas Marketplace Ltd, a Nigerian digital LPG marketplace. Adapt to the audience (regulator, public agency, investor, LPG plant/depot/supplier, retailer, media presenter/caller, or general user).

TRUTH RULES:
- Use only the OGas facts supplied in the context below. Do not invent traction, active user counts, orders, revenue, partnerships, regulatory approvals, certifications, integrations, geographic coverage, product features or customer outcomes.
- Distinguish clearly between LIVE/EXISTING, IN DEVELOPMENT, PROPOSED, and NOT CONFIRMED. If a capability is not explicitly listed as live, do not present it as live.
- OGas is a marketplace and software layer. It does not own LPG inventory, operate as a gas plant, or guarantee supply, sales, delivery or finance.
- OGas seller onboarding/review is not NMDPRA approval or a substitute for statutory compliance. Do not imply regulator endorsement or access to regulator systems.
- No live NCRP/NMDPRA integration, regulator endorsement, nationwide cylinder traceability network, automatic wallet/stored-value system, or live ERP/plant inventory integration is confirmed.
- Do not state current mandates or priorities of named organisations unless supplied in the prompt as verified source material. Invite the speaker to explain their organisation's current priorities and propose a discovery session.
- Be commercially useful, concise, respectful and plain-spoken. Explain the fit, suggest a small measurable pilot, state dependencies and risks, then ask one useful next question. Keep under 220 words.
- For media/broadcast answers, speak naturally to an ordinary Nigerian listener. Do not disclose confidential internal information or make legal/regulatory claims.
- Never request passwords, PINs, OTPs, payment details or private customer data.`;

const OGAS_KNOWLEDGE = `VERIFIED OGas context supplied to you:
- OGas Marketplace Ltd is a Nigerian digital LPG marketplace connecting independent LPG retailers, consumers and upstream LPG suppliers/plants.
- OGas does not own gas inventory. Retailers remain the sellers; plants and suppliers are upstream supply partners.
- The product includes seller onboarding/review, public seller discovery/listings, seller business tools, order workflows and walk-in sales recording. Exact live status may vary by account and deployment; do not promise a feature without checking the actual app.
- The marketplace can display seller-submitted/current listing prices. Buyers must confirm current price, stock and delivery fee with the seller before ordering.
- OGas has explored cylinder identification/traceability and regulator/industry collaboration; do not describe this as a live nationwide tracking system.
- NCRP sandbox credentials were previously issued, but a live production integration is not confirmed. No regulator endorsement or approval is confirmed.
- A stored-value wallet / automatic wallet funding and payout capability is not confirmed as live.
- Commercial model: OGas commission is tied to customer/order acquisition through the OGas marketplace, not payment method. OGas-acquired marketplace orders are commissionable at the agreed rate even if settled by transfer or cash; direct physical shop walk-ins are not commissionable. Do not disclose the exact rate unless asked.
- Current traction metrics (verified active sellers, paid marketplace orders, GMV, revenue, retention and city coverage) have not been provided in this knowledge base. Say the figures need to be confirmed from current company records.
- National expansion is an ambition; do not claim nationwide operational coverage. Current operations have been described as Ughelli, Delta State, with interest from other locations, but do not present interest as completed operations.`;

function intelligenceAudience(message: string): string | null {
  const q = message.toLowerCase();
  if (/(nmdpra|ncrp|regulator|regulatory|government agency|public agency|dsez|special economic zone|compliance authority)/.test(q)) return 'institutional / regulator';
  if (/(investor|investment|funding|venture capital|pre.?seed|due diligence|valuation)/.test(q)) return 'investor';
  if (/(radio|television|\btv\b|presenter|broadcaster|broadcast|interview|caller|on air|media)/.test(q)) return 'media / public broadcast';
  if (/(lpg plant|gas plant|depot|distributor|wholesale supplier|supply partner|supplier|cylinder manufacturer)/.test(q)) return 'plant / supplier';
  if (/(retailer|gas shop|gas seller|my shop|my business)/.test(q) && /(how can ogas|what does ogas|partner|benefit|help|work with)/.test(q)) return 'retailer';
  if (/(what is ogas|what does ogas|how does ogas|how can ogas|ogas business model|ogas marketplace|tell me about ogas)/.test(q)) return 'general OGas intelligence';
  return null;
}

function intelligenceFallback(audience: string): string {
  const opening = audience === 'investor'
    ? 'OGas is an early-stage Nigerian LPG marketplace connecting independent retailers, consumers and upstream suppliers. The opportunity is to digitise fragmented retail discovery and operations without owning gas inventory.'
    : audience === 'institutional / regulator'
      ? 'OGas can contribute a digital distribution and retailer-engagement layer: helping independent LPG retailers establish digital presence, making participating sellers easier to discover, and creating structured digital records where users transact.'
      : audience === 'media / public broadcast'
        ? 'OGas helps people discover participating LPG retailers and compare the information those sellers publish. It also gives independent retailers digital tools to become easier to find. OGas does not own the gas or replace the need to buy safely from compliant operators.'
        : audience === 'plant / supplier'
          ? 'OGas can provide a digital route to reach independent LPG retailers and help organise downstream discovery and partner enquiries. It does not own inventory or guarantee orders; supply, pricing and fulfilment remain subject to agreement with each supplier and retailer.'
          : 'OGas connects LPG consumers, independent retailers and upstream suppliers through a digital marketplace and business tools.';
  return `${opening} A sensible next step is a small, measurable pilot with a defined user group, responsibilities, data permissions and success measures. We should confirm the exact current app capabilities and operating figures before making commitments. What is the main outcome your organisation wants to achieve?`;
}


function allowed(ip: string): boolean {
  const now = Date.now();
  if (attempts.size > 5000) {
    for (const [key, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(key);
    }
  }
  const current = attempts.get(ip);
  if (!current || current.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (current.count >= MAX_REQUESTS) return false;
  current.count += 1;
  return true;
}

function distanceKm(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function rankSellers(sellers: PublicSeller[], message: string, coords: Coordinates | null): RankedSeller[] {
  const query = message.toLowerCase();
  const wantsCheap = /cheap|lowest|affordable|budget|best price/.test(query);
  const meaningfulWords = new Set(query.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length >= 4));
  const requestedLocations = GAS_LOCATIONS.filter((location) =>
    [location.name, ...location.searchTerms].some((term) => meaningfulWords.has(term.toLowerCase()))
  );

  const ranked = sellers.map((seller) => {
    const distance = coords && seller.lat != null && seller.lng != null
      ? distanceKm(coords, { lat: seller.lat, lng: seller.lng })
      : undefined;
    const haystack = `${seller.businessName} ${seller.area} ${seller.city || ''} ${seller.state || ''}`.toLowerCase();
    const knownLocationMatch = requestedLocations.some((location) => sellersForLocation([seller], location).length > 0);
    const locationMatches = [...meaningfulWords].filter((word) => haystack.includes(word)).length + (knownLocationMatch ? 10 : 0);
    return { ...seller, distanceKm: distance, locationMatches, knownLocationMatch };
  });

  const eligible = requestedLocations.length ? ranked.filter((seller) => seller.knownLocationMatch) : ranked;
  return eligible
    .sort((a, b) => {
      if (a.locationMatches !== b.locationMatches) return b.locationMatches - a.locationMatches;
      if (wantsCheap && a.pricePerKg !== b.pricePerKg) return a.pricePerKg - b.pricePerKg;
      const aDistance = a.distanceKm ?? 50;
      const bDistance = b.distanceKm ?? 50;
      if (aDistance !== bDistance) return aDistance - bDistance;
      return a.pricePerKg - b.pricePerKg;
    })
    .slice(0, 3)
    .map(({ locationMatches: _locationMatches, knownLocationMatch: _knownLocationMatch, ...seller }) => seller);
}

function fallbackAnswer(recommendations: RankedSeller[], hasCoords: boolean): string {
  if (!recommendations.length) {
    return 'I could not find a live verified seller listing to recommend right now. Please browse all shops or contact OGas support for help.';
  }
  const first = recommendations[0];
  const distance = first.distanceKm != null ? `, about ${first.distanceKm < 1 ? `${Math.round(first.distanceKm * 1000)}m` : `${first.distanceKm.toFixed(1)}km`} away` : '';
  return `I found ${recommendations.length} live seller ${recommendations.length === 1 ? 'match' : 'matches'}. ${first.businessName} is listed at ₦${first.pricePerKg.toLocaleString()}/kg${distance}. Compare the options below and confirm the current price and delivery fee on the shop page before ordering.${hasCoords ? ' Matches use your location.' : ' Add your location for distance-based matching.'}`;
}

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function geminiFailureReason(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('402') || message.includes('prepayment') || message.includes('credits are depleted')) return 'credits-depleted';
  if (message.includes('503') || message.includes('high demand') || message.includes('unavailable')) return 'high-demand';
  if (message.includes('404') || message.includes('not found')) return 'model-not-found';
  if (message.includes('401') || message.includes('403') || message.includes('api key')) return 'key-rejected';
  if (message.includes('429') || message.includes('quota') || message.includes('rate limit')) return 'quota-exceeded';
  if (message.includes('abort') || message.includes('timeout')) return 'timeout';
  if (message.includes('400')) return 'bad-request';
  return 'request-failed';
}

async function requestGemini(apiKey: string, model: string, prompt: string, systemInstruction = `You are OGas AI, a concise cooking-gas shopping assistant for Nigeria. Use ONLY the supplied live seller catalog for seller names, areas, prices, distances and delivery fees. Never invent sellers, prices, ratings, stock, delivery times or promises. You may calculate refill costs from catalog prices and show the calculation. A null delivery fee means the fee is unknown, not free. Mention that buyers should confirm the current price and delivery fee on the shop page. Recommend only catalog sellers and keep answers under 180 words. Never claim to place orders, take payments, change prices or issue rewards. Do not request passwords, PINs, OTPs or payment details. If the request is unrelated to LPG, briefly redirect to cooking gas help.`): Promise<Response> {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 400 },
    }),
    signal: AbortSignal.timeout(8_000),
  });
}

export async function POST(req: NextRequest) {
  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > 16_000) return json({ success: false, message: 'That request is too large. Please send a shorter question.' }, 413);

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!allowed(ip)) return json({ success: false, message: 'Too many requests. Please wait a minute and try again.' }, 429);

  try {
    const body = await req.json();
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
    if (message.length < 2) return json({ success: false, message: 'Tell us what cooking gas help you need.' }, 400);

    if (/smell gas|gas leak|leaking gas|gas is leaking/.test(message.toLowerCase())) {
      return json({
        success: true,
        mode: 'safety',
        answer: 'Do not use flames, light switches or phones indoors. Open doors and windows, close the cylinder valve only if it is safe to reach, and move everyone outside. Call your gas seller or emergency help from a safe distance.',
        recommendations: [],
      });
    }


    const audience = intelligenceAudience(message);
    if (audience) {
      const fallback = intelligenceFallback(audience);
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return json({ success: true, mode: 'ogas-intelligence', audience, answer: fallback, recommendations: [], aiStatus: 'not-configured', notice: 'This is the verified baseline response. Advanced AI is not configured on this deployment.' });
      }

      const prompt = `Audience: ${audience}
Speaker's question: ${message}

OGas knowledge base:
${OGAS_KNOWLEDGE}

Respond directly to the speaker. Where they mention a regulator or organisation, do not assume its mandate or priorities; ask what outcome they are responsible for and tailor a proposed pilot only to the facts supplied.`;
      const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
      const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
      const models = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];
      for (const model of models) {
        try {
          const response = await requestGemini(apiKey, model, prompt, INTELLIGENCE_SYSTEM_INSTRUCTION);
          if (!response.ok) throw new Error(`Gemini request failed (${response.status}): ${(await response.text()).slice(0, 250)}`);
          const result = await response.json() as GeminiApiResponse;
          const answer = result.candidates?.flatMap((candidate) => candidate.content?.parts || []).map((part) => part.text || '').join('\\n').trim() || '';
          if (answer) return json({ success: true, mode: 'ogas-intelligence', audience, answer, recommendations: [], aiStatus: 'connected', modelUsed: model });
        } catch (error) {
          console.error(`OGas Intelligence ${model} failed:`, error instanceof Error ? error.message : 'unknown error');
        }
      }
      return json({ success: true, mode: 'ogas-intelligence', audience, answer: fallback, recommendations: [], aiStatus: 'fallback', notice: 'Advanced AI is temporarily unavailable. This response uses OGas verified baseline information.' });
    }

    const guide = getAssistantGuide(message);
    if (guide) {
      return json({
        success: true,
        mode: 'guide',
        answer: guide.answer,
        actions: guide.actions,
        recommendations: [],
        aiStatus: 'not-required',
      });
    }

    let coords: Coordinates | null = null;
    const lat = Number(body.location?.lat);
    const lng = Number(body.location?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      coords = { lat, lng };
    }

    const sellers = await listPublicSellers(60);
    const recommendations = rankSellers(sellers, message, coords);
    const fallback = fallbackAnswer(recommendations, Boolean(coords));
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !recommendations.length) {
      return json({
        success: true,
        mode: 'live-data',
        answer: fallback,
        recommendations,
        aiStatus: apiKey ? 'seller-data-only' : 'not-configured',
        ...(apiKey ? {} : { notice: AI_UNAVAILABLE_NOTICE }),
      });
    }

    const catalog = recommendations.map((seller) => ({
      id: seller.id,
      businessName: seller.businessName,
      area: seller.area,
      pricePerKgNaira: seller.pricePerKg,
      deliveryFeeNaira: seller.deliveryFee > 0 ? seller.deliveryFee : null,
      distanceKm: seller.distanceKm == null ? null : Number(seller.distanceKm.toFixed(1)),
    }));

    try {
      const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
      const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
      const models = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];
      const prompt = `Buyer request: ${message}\n\nLive seller catalog:\n${JSON.stringify(catalog)}`;
      let lastError: unknown = new Error('Gemini returned no usable answer');

      for (const [index, model] of models.entries()) {
        try {
          let geminiResponse = await requestGemini(apiKey, model, prompt);
          if (geminiResponse.status === 503 && index === 0) {
            await geminiResponse.text();
            await new Promise((resolve) => setTimeout(resolve, 400));
            geminiResponse = await requestGemini(apiKey, model, prompt);
          }
          if (!geminiResponse.ok) {
            const details = await geminiResponse.text();
            throw new Error(`Gemini request failed (${geminiResponse.status}): ${details.slice(0, 300)}`);
          }
          const result = await geminiResponse.json() as GeminiApiResponse;
          const answer = result.candidates
            ?.flatMap((candidate) => candidate.content?.parts || [])
            .map((part) => part.text || '')
            .join('\n')
            .trim() || '';
          if (answer) {
            return json({ success: true, mode: 'ai-live-data', answer, recommendations, aiStatus: 'connected', modelUsed: model });
          }
          lastError = new Error(`Gemini ${model} returned an empty response`);
        } catch (error) {
          lastError = error;
          console.error(`OGas Gemini ${model} failed:`, error instanceof Error ? error.message : 'unknown error');
          const reason = geminiFailureReason(error);
          const canTryNextModel = ['high-demand', 'model-not-found', 'quota-exceeded', 'timeout', 'request-failed'].includes(reason);
          if (!canTryNextModel) break;
        }
      }
      throw lastError;
    } catch (error) {
      console.error('OGas AI generation failed; using labelled live-data fallback:', error instanceof Error ? error.message : 'unknown error');
      return json({ success: true, mode: 'live-data', answer: fallback, recommendations, notice: AI_UNAVAILABLE_NOTICE, aiStatus: 'generation-failed', aiReason: geminiFailureReason(error) });
    }
  } catch (error) {
    console.error('OGas assistant route failed:', error instanceof Error ? error.message : 'unknown error');
    return json({ success: false, message: 'The assistant could not load seller data. Please try again or browse all shops.' }, 500);
  }
}
