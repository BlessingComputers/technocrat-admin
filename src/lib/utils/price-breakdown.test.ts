import { describe, expect, it } from "vitest";

import { formatPct, pctTone, priceBreakdown } from "./price-breakdown";

describe("priceBreakdown", () => {
  it("returns null when nothing has a price", () => {
    expect(priceBreakdown([])).toBeNull();
    expect(priceBreakdown([{ price: null, basePrice: 100 }])).toBeNull();
  });

  it("reads one marked-up row", () => {
    expect(priceBreakdown([{ price: 115_000, basePrice: 100_000 }])).toEqual({
      base: { min: 100_000, max: 100_000 },
      shelf: { min: 115_000, max: 115_000 },
      pct: { min: 15, max: 15 },
      amount: 15_000,
      missingBase: false,
    });
  });

  it("reads a discount as a negative percent", () => {
    const b = priceBreakdown([{ price: 90, basePrice: 100 }]);
    expect(b?.pct).toEqual({ min: -10, max: -10 });
    expect(b?.amount).toBe(-10);
  });

  it("uses the shelf price as the base when basePrice is missing", () => {
    const b = priceBreakdown([{ price: 500, basePrice: null }]);
    expect(b?.base).toEqual({ min: 500, max: 500 });
    expect(b?.pct).toEqual({ min: 0, max: 0 });
    expect(b?.missingBase).toBe(true);
  });

  it("gives ranges across variants and drops the naira amount", () => {
    const b = priceBreakdown([
      { price: 110, basePrice: 100 },
      { price: 230, basePrice: 200 },
    ]);
    expect(b?.base).toEqual({ min: 100, max: 200 });
    expect(b?.shelf).toEqual({ min: 110, max: 230 });
    expect(b?.pct).toEqual({ min: 10, max: 15 });
    expect(b?.amount).toBeNull();
  });

  it("rounds float noise so one rule reads as one percent", () => {
    const b = priceBreakdown([
      { price: 1149.99, basePrice: 1000 },
      { price: 2300, basePrice: 2000 },
    ]);
    expect(b?.pct).toEqual({ min: 15, max: 15 });
  });

  it("skips unpriced variants", () => {
    const b = priceBreakdown([
      { price: null, basePrice: 50 },
      { price: 120, basePrice: 100 },
    ]);
    expect(b?.base).toEqual({ min: 100, max: 100 });
  });
});

describe("formatPct / pctTone", () => {
  it("formats signs and ranges", () => {
    expect(formatPct({ min: 15, max: 15 })).toBe("+15%");
    expect(formatPct({ min: -10, max: -10 })).toBe("−10%");
    expect(formatPct({ min: 0, max: 0 })).toBe("0%");
    expect(formatPct({ min: 10, max: 12.5 })).toBe("+10% to +12.5%");
  });

  it("picks a tone", () => {
    expect(pctTone({ min: 0, max: 0 })).toBe("none");
    expect(pctTone({ min: 0, max: 10 })).toBe("up");
    expect(pctTone({ min: -5, max: 0 })).toBe("down");
    expect(pctTone({ min: -5, max: 10 })).toBe("mixed");
  });
});
