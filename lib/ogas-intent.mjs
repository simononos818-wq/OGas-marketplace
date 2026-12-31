// Deterministic request classification. This module never executes transactions.
export function parseLpgRequest(input) {
  const text = typeof input === 'string' ? input.trim().slice(0, 500).toLowerCase() : '';
  if (/\b(leak|leaking|smell gas|smell of gas)\b/.test(text)) return { intent: 'safety', quantityKg: null };
  const match = text.match(/\b(\d+(?:\.\d+)?)\s*(kg|kilograms?|metric\s+tonnes?|tonnes?|tons?|mt)\b/);
  const words = text.match(/\b(one|two|three|four|five)\s+(tonnes?|tons?|mt|kg)\b/);
  const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const amount = match ? Number(match[1]) : words ? numbers[words[1]] : null;
  const unit = match ? match[2] : words ? words[2] : null;
  const kg = amount == null || !Number.isFinite(amount) || amount <= 0 ? null : amount * (/^(metric|ton|mt)/.test(unit || '') ? 1000 : 1);
  const bulk = (kg != null && kg >= 1000) || /\b(bulk|tonnes?|tons?|procurement|tanker)\b/.test(text);
  const buy = /\b(buy|order|need|want|refill|fill|purchase|supply|supplier|gas|lpg)\b/.test(text);
  if (bulk) return { intent: 'bulk', quantityKg: kg };
  if (buy) return { intent: 'retail', quantityKg: kg };
  return { intent: 'unknown', quantityKg: null };
}
