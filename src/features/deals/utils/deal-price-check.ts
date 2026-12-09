// The price check on a deal that has not started: what customers would pay
// for each item, read from the markup preview (a dry run that writes nothing).
//
// The preview speaks rules, not deals, so a deal's targets are turned into
// preview calls here:
//
// - An item target (one product or one part) is grouped with the other item
//   targets at the same percentage into one call that narrows an all-items
//   dry run to those ids. One call instead of one per item: a deal of 34
//   products is one request, not 34, which matters under the backend's
//   per-IP rate cap.
// - A category, brand or part-type target is one call with that scope.
//
// The grouped call is an all-items dry run, so its `coveredByOtherRule` is
// measured against the wrong rule and is ignored. A deal's item rule is the
// most specific scope there is: only another rule on the same item can beat
// it, and that makes the target fail at start, which the start table reports.

import type { DealTarget } from "../types/deals";

/** The backend caps `productIds` / `partIds` at 200 per preview. */
const PREVIEW_MAX_IDS = 200;

export interface ProductPreviewInput {
  markupPercentage: number;
  categoryId?: string;
  brandId?: string;
  productIds?: string[];
  /**
   * Ask 63 (#358): price the dry run as a deal rule, below cost if the
   * percentage says so. Backends without #358 drop the unknown key and floor
   * at cost, which is also what a start does on them, so the check stays
   * true either way.
   */
  skipCostFloor: true;
}

export interface PartPreviewInput {
  markupPercentage: number;
  categoryId?: string;
  brandId?: string;
  partTypeId?: string;
  partIds?: string[];
}

export type PreviewRequest =
  | { entity: "product"; itemScoped: boolean; input: ProductPreviewInput }
  | { entity: "part"; itemScoped: boolean; input: PartPreviewInput };

/** The slice of a product preview row the check reads. */
export interface ProductPreviewRow {
  variantId: string;
  productName: string;
  currentPrice: number;
  projectedPrice: number;
  costPrice: number;
  coveredByOtherRule?: boolean;
}

/** The slice of a part preview row the check reads. Parts have no cost floor. */
export interface PartPreviewRow {
  partId: string;
  name: string;
  currentPrice: number | null;
  projectedPrice: number | null;
  costPrice?: number | null;
  coveredByOtherRule?: boolean;
}

export type PreviewResponse =
  | { entity: "product"; itemScoped: boolean; rows: ProductPreviewRow[] }
  | { entity: "part"; itemScoped: boolean; rows: PartPreviewRow[] };

/** One item the deal would price. */
export interface PriceCheckItem {
  key: string;
  entity: "product" | "part";
  name: string;
  /** What it sells for today, with any standing markup. */
  currentPrice: number;
  /** What it would sell for once the deal starts. */
  dealPrice: number;
  costPrice: number | null;
}

export interface PriceCheck {
  /** Items the deal would price. */
  items: PriceCheckItem[];
  /** Items in a category or brand target that a more specific rule keeps. */
  covered: number;
  /**
   * Products the cost floor stops at their cost price: a smaller discount than
   * the deal says, or none when cost equals base. Empty once ask 63 ships.
   */
  heldAtCost: PriceCheckItem[];
  /** Items the deal would sell below their recorded cost (after ask 63). */
  belowCost: PriceCheckItem[];
  /** The cheapest item once the deal starts. */
  lowest: PriceCheckItem | null;
  /** The five largest cuts in naira against today's price, largest first. */
  biggestCuts: PriceCheckItem[];
}

/** Turn a deal's targets into the fewest preview calls that cover them. */
export function previewRequests(targets: DealTarget[]): PreviewRequest[] {
  const requests: PreviewRequest[] = [];
  const productIds = new Map<number, string[]>();
  const partIds = new Map<number, string[]>();

  for (const t of targets) {
    const pct = t.markupPercentage;
    if (t.entityType === "product") {
      if (t.productId) {
        productIds.set(pct, [...(productIds.get(pct) ?? []), t.productId]);
      } else {
        requests.push({
          entity: "product",
          itemScoped: false,
          input: {
            markupPercentage: pct,
            ...(t.categoryId && { categoryId: t.categoryId }),
            ...(t.brandId && { brandId: t.brandId }),
            skipCostFloor: true,
          },
        });
      }
    } else if (t.partId) {
      partIds.set(pct, [...(partIds.get(pct) ?? []), t.partId]);
    } else {
      requests.push({
        entity: "part",
        itemScoped: false,
        input: {
          markupPercentage: pct,
          ...(t.categoryId && { categoryId: t.categoryId }),
          ...(t.brandId && { brandId: t.brandId }),
          ...(t.partTypeId && { partTypeId: t.partTypeId }),
        },
      });
    }
  }

  for (const [pct, ids] of productIds) {
    for (const chunk of chunks(ids)) {
      requests.push({
        entity: "product",
        itemScoped: true,
        input: { markupPercentage: pct, productIds: chunk, skipCostFloor: true },
      });
    }
  }
  for (const [pct, ids] of partIds) {
    for (const chunk of chunks(ids)) {
      requests.push({
        entity: "part",
        itemScoped: true,
        input: { markupPercentage: pct, partIds: chunk },
      });
    }
  }

  return requests;
}

/**
 * Merge the preview answers into one check. An item in two targets (a product
 * that is also in a category target) is priced by its item target, the more
 * specific rule, so an item-scoped row wins.
 */
export function summarisePriceCheck(responses: PreviewResponse[]): PriceCheck {
  const byKey = new Map<string, { item: PriceCheckItem; itemScoped: boolean }>();
  const coveredKeys = new Set<string>();

  const put = (item: PriceCheckItem, itemScoped: boolean, covered: boolean) => {
    if (covered) {
      coveredKeys.add(item.key);
      return;
    }
    const seen = byKey.get(item.key);
    if (!seen || (itemScoped && !seen.itemScoped)) byKey.set(item.key, { item, itemScoped });
  };

  for (const res of responses) {
    if (res.entity === "product") {
      for (const r of res.rows) {
        put(
          {
            key: `product:${r.variantId}`,
            entity: "product",
            name: r.productName,
            currentPrice: r.currentPrice,
            dealPrice: r.projectedPrice,
            costPrice: r.costPrice,
          },
          res.itemScoped,
          !res.itemScoped && r.coveredByOtherRule === true,
        );
      }
    } else {
      for (const r of res.rows) {
        if (r.currentPrice == null || r.projectedPrice == null) continue;
        put(
          {
            key: `part:${r.partId}`,
            entity: "part",
            name: r.name,
            currentPrice: r.currentPrice,
            dealPrice: r.projectedPrice,
            costPrice: r.costPrice ?? null,
          },
          res.itemScoped,
          !res.itemScoped && r.coveredByOtherRule === true,
        );
      }
    }
  }

  const items = [...byKey.values()].map((v) => v.item);
  for (const key of byKey.keys()) coveredKeys.delete(key);

  const hasCost = (i: PriceCheckItem): i is PriceCheckItem & { costPrice: number } =>
    i.costPrice != null && i.costPrice > 0;

  return {
    items,
    covered: coveredKeys.size,
    // Parts have no floor, so only a product can be held at cost.
    heldAtCost: items.filter(
      (i) => i.entity === "product" && hasCost(i) && i.dealPrice === i.costPrice,
    ),
    belowCost: items.filter((i) => hasCost(i) && i.dealPrice < i.costPrice),
    lowest: items.reduce<PriceCheckItem | null>(
      (low, i) => (low === null || i.dealPrice < low.dealPrice ? i : low),
      null,
    ),
    biggestCuts: [...items]
      .filter((i) => i.currentPrice > i.dealPrice)
      .sort((a, b) => b.currentPrice - b.dealPrice - (a.currentPrice - a.dealPrice))
      .slice(0, 5),
  };
}

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += PREVIEW_MAX_IDS) out.push(list.slice(i, i + PREVIEW_MAX_IDS));
  return out;
}
