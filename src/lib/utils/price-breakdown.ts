/**
 * Base price → markup → storefront price, for the catalogue list rows.
 *
 * The backend stores `basePrice` (what staff type, what PATCH `price` sets)
 * and `price` (the shelf price: base with the winning markup rule or running
 * deal applied). Rows saved before markup rules have no `basePrice`; the
 * backend treats their stored `price` as the base (parts fx.reprice does the
 * same), so this does too and reports `missingBase`.
 */

export interface PriceRange {
  min: number;
  max: number;
}

export interface PricePoint {
  price: number | null;
  basePrice?: number | null;
}

export interface PriceBreakdown {
  base: PriceRange;
  shelf: PriceRange;
  /** Signed percent, storefront vs base. Negative = discount or deal. */
  pct: PriceRange;
  /** Naira difference, only when every priced row has the same base and shelf price. */
  amount: number | null;
  /** At least one row had no `basePrice`; its shelf price stood in. */
  missingBase: boolean;
}

function range(values: number[]): PriceRange {
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Round to one decimal so 14.999…% and 15% read as one markup. */
function roundPct(n: number): number {
  return Math.round(n * 10) / 10;
}

export function priceBreakdown(points: PricePoint[]): PriceBreakdown | null {
  const priced = points.filter(
    (p): p is PricePoint & { price: number } => p.price != null,
  );
  if (priced.length === 0) return null;

  let missingBase = false;
  const rows = priced.map((p) => {
    const hasBase = p.basePrice != null && p.basePrice > 0;
    if (!hasBase) missingBase = true;
    const base = hasBase ? (p.basePrice as number) : p.price;
    return { base, shelf: p.price, pct: roundPct((p.price / base - 1) * 100) };
  });

  const base = range(rows.map((r) => r.base));
  const shelf = range(rows.map((r) => r.shelf));
  const sameRow = base.min === base.max && shelf.min === shelf.max;

  return {
    base,
    shelf,
    pct: range(rows.map((r) => r.pct)),
    amount: sameRow ? shelf.min - base.min : null,
    missingBase,
  };
}

/** "+15%", "−10%", "0%"; a range reads "+10% to +15%". */
export function formatPct(pct: PriceRange): string {
  const one = (n: number) =>
    n > 0 ? `+${n}%` : n < 0 ? `−${Math.abs(n)}%` : "0%";
  return pct.min === pct.max ? one(pct.min) : `${one(pct.min)} to ${one(pct.max)}`;
}

/** Tone for the markup badge: up, down (discount or deal) or none. */
export function pctTone(pct: PriceRange): "up" | "down" | "none" | "mixed" {
  if (pct.min === 0 && pct.max === 0) return "none";
  if (pct.min >= 0) return "up";
  if (pct.max <= 0) return "down";
  return "mixed";
}
