const MAX_KOBO = Number.MAX_SAFE_INTEGER;

export function assertPositiveKobo(value: unknown, label = 'amountKobo'): asserts value is number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > MAX_KOBO
  ) {
    throw new Error(`${label} must be a positive safe integer in kobo`);
  }
}

export function nairaToKobo(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('Amount must be a positive Naira value');
  }
  const kobo = Math.round(value * 100);
  assertPositiveKobo(kobo);
  if (Math.abs(value * 100 - kobo) > 1e-7) {
    throw new Error('Amount has precision smaller than one kobo');
  }
  return kobo;
}

export function koboToNaira(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Kobo amount must be a safe integer');
  }
  return value / 100;
}
