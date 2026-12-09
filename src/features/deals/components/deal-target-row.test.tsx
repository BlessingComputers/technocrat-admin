// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DealTargetRow,
  draftToTarget,
  emptyTargetDraft,
  targetToDraft,
} from "./deal-target-row";
import type { DealTarget } from "../types/deals";

// Products find nothing for "kingston 32gb"; parts find one. That is the
// case staff hit with RAM and SSDs on the Product tab.
vi.mock("../api/deals.queries", () => ({
  useDealItemSearch: (entity: "product" | "part", term: string) => ({
    data:
      entity === "part" && term === "kingston 32gb"
        ? [{ id: "p-1", name: "Kingston 32GB DDR5 Desktop RAM" }]
        : [],
    isFetching: false,
  }),
  useDealCategories: () => ({ data: [] }),
  useDealBrands: () => ({ data: [] }),
  useDealPartTypes: () => ({ data: [] }),
  useClashRules: () => ({ data: [] }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function row(onChange = vi.fn()) {
  render(
    <DealTargetRow
      index={0}
      draft={emptyTargetDraft("product")}
      onChange={onChange}
      onRemove={vi.fn()}
      canRemove
      uniformDiscount={false}
      sharedDiscount=""
    />,
  );
  return onChange;
}

function type(text: string) {
  fireEvent.change(screen.getByPlaceholderText(/by name, model or part number/), {
    target: { value: text },
  });
  act(() => vi.advanceTimersByTime(300)); // past the picker's 250 ms debounce
}

describe("DealTargetRow empty product search", () => {
  it("offers the parts catalogue when only parts match", () => {
    vi.useFakeTimers();
    const onChange = row();
    type("kingston 32gb");

    fireEvent.click(screen.getByRole("button", { name: "1 part matches. Switch to Part" }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: "part", item: null }),
    );
  });

  it("offers nothing when neither catalogue matches", () => {
    vi.useFakeTimers();
    row();
    type("zum smart tv");

    expect(screen.getByText(/No products match/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull();
  });
});

// Editing a draft loads its saved targets back into the form. Saving without a
// change must send the same targets, or an untouched edit would rewrite the deal.
describe("targetToDraft", () => {
  const cases: DealTarget[] = [
    { entityType: "product", productId: "prod-1", markupPercentage: -27.3, notes: "Dell OptiPlex 7020" },
    { entityType: "product", categoryId: "cat-1", brandId: "brand-1", markupPercentage: -10 },
    { entityType: "part", partTypeId: "type-1", markupPercentage: -5 },
    { entityType: "part", partId: "part-1", markupPercentage: -12, notes: "Kingston 32GB" },
  ];

  it.each(cases)("round-trips a $entityType target", (target) => {
    expect(draftToTarget(targetToDraft(target), null)).toEqual({
      ...target,
      notes: target.notes,
    });
  });

  it("names an exact item with no saved name instead of showing its id", () => {
    const draft = targetToDraft({ entityType: "product", productId: "prod-9", markupPercentage: -5 });
    expect(draft.item).toEqual({ id: "prod-9", name: "Selected item" });
  });
});
