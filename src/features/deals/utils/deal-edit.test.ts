import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/error";

import {
  liveRuleCounts,
  type DealDetail,
  type DealTarget,
} from "../types/deals";
import {
  dealErrorMessage,
  describeDealEditOutcome,
  describeDuplicateTargets,
  duplicateTargetMap,
  isDealBusy,
  planDealEdit,
  planMovesNoPrice,
} from "./deal-edit";

const p = (productId: string, pct: number): DealTarget => ({
  entityType: "product",
  productId,
  markupPercentage: pct,
});

const rule = (productId: string, pct: number, isActive = true) => ({
  id: `r-${productId}`,
  markupPercentage: pct,
  isActive,
  productId,
});

function activeDeal(targets: DealTarget[], rules: ReturnType<typeof rule>[]): DealDetail {
  return {
    id: "d1",
    dealId: "DEAL-1",
    name: "Flash",
    status: "ACTIVE",
    targets,
    productRuleCount: rules.length,
    partRuleCount: 0,
    rules: { products: rules, parts: [] },
  } as unknown as DealDetail;
}

describe("planDealEdit", () => {
  it("counts added, removed, repriced and unchanged targets against the live rules", () => {
    const deal = activeDeal(
      [p("a", -20), p("b", -20), p("c", -20)],
      [rule("a", -20), rule("b", -20), rule("c", -20)],
    );
    const plan = planDealEdit(deal, [p("a", -20), p("b", -25), p("d", -20)]);
    expect(plan).toEqual({ added: 1, removed: 1, updated: 1, unchanged: 1 });
    expect(planMovesNoPrice(plan)).toBe(false);
  });

  it("counts a target that failed at start as added, because a save retries it", () => {
    // "b" is listed but has no live rule: it failed when the deal started.
    const deal = activeDeal([p("a", -20), p("b", -20)], [rule("a", -20)]);
    expect(planDealEdit(deal, [p("a", -20), p("b", -20)])).toEqual({
      added: 1,
      removed: 0,
      updated: 0,
      unchanged: 1,
    });
  });

  it("counts a live rule that no target lists as removed, and ignores cancelled rules", () => {
    const deal = activeDeal(
      [p("a", -20)],
      [rule("a", -20), rule("orphan", -10), rule("old", -10, false)],
    );
    expect(planDealEdit(deal, [p("a", -20)]).removed).toBe(1);
  });

  it("moves no price when only the name or terms change", () => {
    const deal = activeDeal([p("a", -20)], [rule("a", -20)]);
    expect(planMovesNoPrice(planDealEdit(deal, [p("a", -20)]))).toBe(true);
  });

  it("falls back to the saved targets when the detail has no rules", () => {
    const deal = { ...activeDeal([p("a", -20)], []), rules: undefined } as DealDetail;
    expect(planDealEdit(deal, [p("a", -30)])).toEqual({
      added: 0,
      removed: 0,
      updated: 1,
      unchanged: 0,
    });
  });
});

describe("duplicateTargetMap", () => {
  it("finds the second target on the same exact scope, whatever the percentage", () => {
    expect(duplicateTargetMap([p("a", -20), p("b", -20), p("a", -30)])).toEqual(
      new Map([[2, 0]]),
    );
  });

  it("finds every repeat in one pass, each pointing at the first of its scope", () => {
    expect(
      duplicateTargetMap([p("a", -20), p("b", -20), p("a", -20), p("b", -20), p("a", -20)]),
    ).toEqual(
      new Map([
        [2, 0],
        [3, 1],
        [4, 0],
      ]),
    );
  });

  it("keeps a product and a part with one id apart", () => {
    expect(
      duplicateTargetMap([
        p("x", -20),
        { entityType: "part", partId: "x", markupPercentage: -20 },
      ]).size,
    ).toBe(0);
  });

  it("does not count empty rows as repeats", () => {
    const empty: DealTarget = { entityType: "product", markupPercentage: -20 };
    expect(duplicateTargetMap([empty, empty]).size).toBe(0);
  });
});

describe("describeDuplicateTargets", () => {
  it("names both rows and the item for one repeat", () => {
    const targets = [p("a", -20), { ...p("a", -20), notes: "Internal SSD 128GB" }];
    expect(describeDuplicateTargets(new Map([[1, 0]]), targets)).toBe(
      "Targets 1 and 2 both put “Internal SSD 128GB” on sale. A deal can list each item only once. Remove one of the two.",
    );
  });

  it("falls back to the scope when the repeat is a category or brand", () => {
    const c: DealTarget = { entityType: "product", categoryId: "c1", markupPercentage: -20 };
    expect(describeDuplicateTargets(new Map([[1, 0]]), [c, c])).toContain(
      "both put the same category and brand on sale",
    );
  });

  it("lists several repeats and counts the rest past eight", () => {
    const repeats = new Map(Array.from({ length: 10 }, (_, i) => [i + 10, i] as [number, number]));
    expect(describeDuplicateTargets(repeats, [])).toBe(
      "10 targets repeat an earlier one (11 repeats 1, 12 repeats 2, 13 repeats 3, 14 repeats 4, 15 repeats 5, 16 repeats 6, 17 repeats 7, 18 repeats 8, and 2 more). A deal can list each item only once. Remove the repeats; the first of each stays.",
    );
  });
});

describe("liveRuleCounts", () => {
  it("counts only active rules on a running deal, so a removal shows", () => {
    const deal = activeDeal([p("a", -20)], [rule("a", -20), rule("gone", -20, false)]);
    expect(liveRuleCounts(deal)).toEqual({ product: 1, part: 0 });
  });

  it("keeps the stored counts on an ended deal, where every rule is inactive", () => {
    const deal = {
      ...activeDeal([p("a", -20)], [rule("a", -20, false)]),
      status: "ENDED",
    } as DealDetail;
    expect(liveRuleCounts(deal)).toEqual({ product: 1, part: 0 });
  });
});

describe("dealErrorMessage", () => {
  const busy = new ApiError("Request failed with status 409", 409, {
    message: "Deal DEAL-1 is busy",
    code: "DEAL_BUSY",
  });

  it("reads DEAL_BUSY as try again, not as a failure", () => {
    expect(isDealBusy(busy)).toBe(true);
    expect(dealErrorMessage(busy, "x")).toMatch(/Nothing was saved\. Try again in a moment\./);
  });

  it("keeps the backend sentence for other errors", () => {
    const err = new ApiError("Request failed with status 400", 400, {
      message: "A deal needs at least one target",
    });
    expect(isDealBusy(err)).toBe(false);
    expect(dealErrorMessage(err, "x")).toBe("A deal needs at least one target");
  });
});

describe("describeDealEditOutcome", () => {
  it("names what changed when every change applied", () => {
    expect(
      describeDealEditOutcome({
        results: [
          { index: 0, entityType: "product", action: "added", success: true },
          { index: 1, entityType: "product", action: "unchanged", success: true },
          { index: 0, entityType: "product", action: "removed", success: true },
        ],
        targetsFailed: 0,
        previousTargets: [],
      }),
    ).toBe("Deal updated: 1 added, 1 removed. Prices changed now.");
  });

  it("leads with the failures on a half-applied edit", () => {
    expect(
      describeDealEditOutcome({
        results: [
          { index: 0, entityType: "product", action: "added", success: false, error: "taken" },
        ],
        targetsFailed: 1,
        previousTargets: [],
      }),
    ).toMatch(/^Saved, but 1 change did not apply/);
  });
});
