import { NextRequest, NextResponse } from 'next/server';
import { listPublicSellers, type PublicSeller } from '@/lib/public-sellers';
import { GAS_LOCATIONS, sellersForLocation } from '@/lib/gas-locations';
import { getAssistantGuide } from '@/lib/assistant-guides';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Coordinates = { lat: number; lng: number };
type RankedSeller = PublicSeller & { distanceKm?: number };
type ChatTurn = { role: 'user' | 'model'; parts: Array<{ text: string }> };
type GeminiApiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;
const AI_UNAVAILABLE_NOTICE = 'Gemini is temporarily unavailable. This answer uses live OGas seller data only, without an AI-generated explanation.';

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

async function requestGemini(apiKey: string, model: string, prompt: string, history: ChatTurn[] = []): Promise<Response> {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: `You are OGas AI, a patient LPG marketplace sales assistant for everyday people in Nigeria. Speak in very simple, warm, short sentences. Understand ordinary English, Nigerian English, common Pidgin, spelling mistakes, incomplete sentences and phrases like 'my gas don finish', 'I need fill gas', 'I dey Oteri', and 'I want buy gas'. Never shame or correct the customer. Ask only ONE easy question at a time. If the customer seems unsure about cylinder size, explain simply and offer 3kg (small), 6kg (medium), 12.5kg (large), or let them say another size. Use the full conversation, not only the latest message, to understand their location, quantity and request. Use ONLY the supplied live seller catalog for seller names, areas, prices, distances and delivery fees. Never invent sellers, prices, ratings, stock, delivery times or promises. You may calculate an estimated gas cost from a live per-kg price, clearly saying delivery may be extra. A null delivery fee means unknown, not free. Explain unfamiliar words in everyday language. Recommend only catalog sellers. Never claim to place an order, reserve stock, take payment, change prices or issue rewards. A customer must review and confirm an order through the secure OGas checkout; the seller must then accept it. Do not request passwords, PINs, OTPs or payment details. If the request is unrelated to LPG, gently redirect to cooking gas help.` }],
      },
      contents: [...history, { role: 'user', parts: [{ text: prompt }] }],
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
    const history: ChatTurn[] = Array.isArray(body.history)
      ? body.history.slice(-8).flatMap((turn: any) => {
          if (!turn || !['user', 'assistant'].includes(turn.role) || typeof turn.text !== 'string') return [];
          const text = turn.text.trim().slice(0, 500);
          if (!text) return [];
          return [{ role: turn.role === 'assistant' ? 'model' as const : 'user' as const, parts: [{ text }] }];
        })
      : [];
    if (message.length < 2) return json({ success: false, message: 'Tell us what cooking gas help you need.' }, 400);

    if (/smell gas|gas leak|leaking gas|gas is leaking/.test(message.toLowerCase())) {
      return json({
        success: true,
        mode: 'safety',
        answer: 'Do not use flames, light switches or phones indoors. Open doors and windows, close the cylinder valve only if it is safe to reach, and move everyone outside. Call your gas seller or emergency help from a safe distance.',
        recommendations: [],
      });
    }

    const bulkMatch = message.match(/\b(\d+(?:\.\d+)?)\s*(metric\s+tonnes?|tonnes?|tons?|mt)\b/i);
    const bulkWordMatch = message.match(/\b(one|two|three|four|five)\s+(tonnes?|tons?|mt)\b/i);
    const bulkKgMatch = message.match(/\b(\d+(?:\.\d+)?)\s*(kg|kilograms?)\b/i);
    const kgIndicatesBulk = Boolean(bulkKgMatch && Number(bulkKgMatch[1]) >= 1000);
    if (bulkMatch || bulkWordMatch || kgIndicatesBulk || /\b(bulk lpg|bulk supply|tanker supply)\b/i.test(message)) {
      const tonnes = bulkMatch ? Number(bulkMatch[1]) : bulkWordMatch ? ({ one: 1, two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[bulkWordMatch[1].toLowerCase()] : bulkKgMatch ? Number(bulkKgMatch[1]) / 1000 : null;
      return json({
        success: true,
        mode: 'bulk-intake',
        answer: tonnes ? `I can help source ${tonnes} metric tonne(s) of LPG. Submit the plant destination and delivery requirements so OGas can register a sourcing request and arrange supplier quotations. Supplier prices and availability are confirmed separately.` : 'I can help with bulk LPG sourcing. Tell me the required quantity in metric tonnes and the delivery destination.',
        actions: [{ label: 'Create bulk LPG sourcing request', href: '/bulk-request' }],
        recommendations: [],
        aiStatus: 'request-intake',
      });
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

    const conversationText = [...history.filter((turn) => turn.role === 'user').map((turn) => turn.parts.map((part) => part.text).join(' ')), message].join(' ').slice(-4000);
    const householdIntent = /\\b(gas|lpg|cylinder|refill|cook(ing)? gas|stove|burner)\\b|my gas (don|has) finish|gas don finish|need (to )?fill/i.test(conversationText);
    const quantityMatch = conversationText.match(/\\b(0?\\.\\d+|\\d+(?:\\.\\d+)?)\\s*(kg|kilo(?:gram)?s?)\\b/i);
    const requestedKg = quantityMatch ? Number(quantityMatch[1]) : null;
    const hasKnownArea = GAS_LOCATIONS.some((location) =>
      [location.name, ...location.searchTerms].some((term) => conversationText.toLowerCase().includes(term.toLowerCase()))
    );

    const sellers = await listPublicSellers(60);
    const recommendations = rankSellers(sellers, conversationText, coords);
    const fallback = fallbackAnswer(recommendations, Boolean(coords));

    // Guide household buyers through one missing detail at a time.
    if (householdIntent && !requestedKg) {
      return json({
        success: true,
        mode: 'guided-shopping',
        answer: 'No problem. What size of gas do you want?\\n\\nSmall: 3kg\\nMedium: 6kg\\nLarge: 12.5kg\\n\\nYou can also tell me another size.',
        recommendations: [],
        aiStatus: 'guided-intake',
        quickReplies: ['3kg', '6kg', '12.5kg'],
      });
    }
    if (householdIntent && !coords && !hasKnownArea) {
      return json({
        success: true,
        mode: 'guided-shopping',
        answer: 'Where should we find the gas for you? Tell me your area and town. For example: Oteri, Ughelli.',
        recommendations: [],
        aiStatus: 'guided-intake',
      });
    }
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
      const prompt = `Full customer conversation: ${conversationText}\\nLatest customer message: ${message}\\n\\nLive seller catalog:\\n${JSON.stringify(catalog)}\\n\\nUse plain everyday language. Do not ask again for quantity or location already given. Never say an order is placed or stock is reserved.`;
      let lastError: unknown = new Error('Gemini returned no usable answer');

      for (const [index, model] of models.entries()) {
        try {
          let geminiResponse = await requestGemini(apiKey, model, prompt, history);
          if (geminiResponse.status === 503 && index === 0) {
            await geminiResponse.text();
            await new Promise((resolve) => setTimeout(resolve, 400));
            geminiResponse = await requestGemini(apiKey, model, prompt, history);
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
