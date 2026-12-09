import { describe, expect, it } from "vitest";

import type { DealTarget } from "../types/deals";
import {
  previewRequests,
  summarisePriceCheck,
  type ProductPreviewRow,
} from "./deal-price-check";

const product = (productId: string, pct = -20): DealTarget => ({
  entityType: "product",
  productId,
  markupPercentage: pct,
});

const row = (over: Partial<ProductPreviewRow> & { variantId: string }): ProductPreviewRow => ({
  productName: over.variantId,
  currentPrice: 110_000,
  projectedPrice: 80_000,
  costPrice: 50_000,
  ...over,
});

describe("previewRequests", () => {
  it("groups item targets at one percentage into one call", () => {
    const requests = previewRequests([product("a"), product("b"), product("c", -10)]);
    expect(requests).toEqual([
      {
        entity: "product",
        itemScoped: true,
        input: { markupPercentage: -20, productIds: ["a", "b"], skipCostFloor: true },
      },
      {
        entity: "product",
        itemScoped: true,
        input: { markupPercentage: -10, productIds: ["c"], skipCostFloor: true },
      },
    ]);
  });

  it("splits more than 200 items into calls of 200", () => {
    const targets = Array.from({ length: 250 }, (_, i) => product(`p${i}`));
    const sizes = previewRequests(targets).map(
      (r) => (r.input as { productIds: string[] }).productIds.length,
    );
    expect(sizes).toEqual([200, 50]);
  });

  it("sends each taxonomy target as its own scoped call", () => {
    const requests = previewRequests([
      { entityType: "product", categoryId: "cat", markupPercentage: -15 },
      { entityType: "part", partTypeId: "screens", brandId: "hp", markupPercentage: -5 },
      { entityType: "part", partId: "x", markupPercentage: -5 },
    ]);
    expect(requests).toEqual([
      {
        entity: "product",
        itemScoped: false,
        input: { markupPercentage: -15, categoryId: "cat", skipCostFloor: true },
      },
      {
        entity: "part",
        itemScoped: false,
        input: { markupPercentage: -5, brandId: "hp", partTypeId: "screens" },
      },
      { entity: "part", itemScoped: true, input: { markupPercentage: -5, partIds: ["x"] } },
    ]);
  });
});

describe("summarisePriceCheck", () => {
  it("finds the items the cost floor holds at cost", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: true,
        rows: [
          row({ variantId: "held", currentPrice: 110_000, projectedPrice: 100_000, costPrice: 100_000 }),
          row({ variantId: "fine" }),
        ],
      },
    ]);
    expect(check.items).toHaveLength(2);
    expect(check.heldAtCost.map((i) => i.key)).toEqual(["product:held"]);
    expect(check.belowCost).toEqual([]);
  });

  it("flags a deal price below the recorded cost", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: true,
        rows: [row({ variantId: "v", projectedPrice: 40_000, costPrice: 50_000 })],
      },
    ]);
    expect(check.belowCost.map((i) => i.key)).toEqual(["product:v"]);
    expect(check.heldAtCost).toEqual([]);
  });

  it("does not treat a zero cost as a floor", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: true,
        rows: [row({ variantId: "v", projectedPrice: 0, costPrice: 0 })],
      },
    ]);
    expect(check.heldAtCost).toEqual([]);
    expect(check.belowCost).toEqual([]);
  });

  it("ranks the lowest price and the biggest cuts in naira", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: true,
        rows: [
          row({ variantId: "small", currentPrice: 20_000, projectedPrice: 15_000 }),
          row({ variantId: "big", currentPrice: 1_000_000, projectedPrice: 700_000 }),
          row({ variantId: "same", currentPrice: 50_000, projectedPrice: 50_000 }),
        ],
      },
    ]);
    expect(check.lowest?.key).toBe("product:small");
    expect(check.biggestCuts.map((i) => i.key)).toEqual(["product:big", "product:small"]);
  });

  it("lets an item target win over a category target for the same item", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: false,
        rows: [row({ variantId: "v", projectedPrice: 90_000 })],
      },
      {
        entity: "product",
        itemScoped: true,
        rows: [row({ variantId: "v", projectedPrice: 60_000 })],
      },
    ]);
    expect(check.items).toHaveLength(1);
    expect(check.items[0].dealPrice).toBe(60_000);
  });

  it("counts category items that a more specific rule keeps", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: false,
        rows: [
          row({ variantId: "kept", coveredByOtherRule: true }),
          row({ variantId: "priced" }),
        ],
      },
    ]);
    expect(check.covered).toBe(1);
    expect(check.items.map((i) => i.key)).toEqual(["product:priced"]);
  });

  it("ignores coveredByOtherRule on a grouped item call", () => {
    const check = summarisePriceCheck([
      {
        entity: "product",
        itemScoped: true,
        rows: [row({ variantId: "v", coveredByOtherRule: true })],
      },
    ]);
    expect(check.covered).toBe(0);
    expect(check.items).toHaveLength(1);
  });

  it("skips parts with no price and never holds a part at cost", () => {
    const check = summarisePriceCheck([
      {
        entity: "part",
        itemScoped: true,
        rows: [
          { partId: "none", name: "No price", currentPrice: null, projectedPrice: null },
          { partId: "p", name: "Screen", currentPrice: 30_000, projectedPrice: 20_000, costPrice: 20_000 },
        ],
      },
    ]);
    expect(check.items.map((i) => i.key)).toEqual(["part:p"]);
    expect(check.heldAtCost).toEqual([]);
  });
});
