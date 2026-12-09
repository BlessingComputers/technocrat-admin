// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/error";

import { dealsService } from "../api/deals.service";
import type { Deal } from "../types/deals";
import { DealPriceCheck } from "./deal-price-check";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const deal = {
  id: "d1",
  dealId: "DEAL-1",
  name: "Weekend Laptop Sale",
  status: "DRAFT",
  targets: [
    { entityType: "product", productId: "p1", markupPercentage: -20 },
    { entityType: "product", productId: "p2", markupPercentage: -20 },
  ],
} as unknown as Deal;

function renderCheck() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DealPriceCheck deal={deal} />
    </QueryClientProvider>,
  );
}

describe("DealPriceCheck", () => {
  it("sends the products in one dry run and names those held at cost", async () => {
    const preview = vi.spyOn(dealsService, "previewProducts").mockResolvedValue([
      { variantId: "v1", productName: "HP Omen 16", currentPrice: 2_623_280, projectedPrice: 2_384_800, costPrice: 2_384_800 },
      { variantId: "v2", productName: "Dell OptiPlex 7020", currentPrice: 1_307_000, projectedPrice: 1_045_600, costPrice: 900_000 },
    ]);
    renderCheck();

    expect(await screen.findByText("1 of 2 products stop at their cost price")).toBeTruthy();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(preview).toHaveBeenCalledWith({
      markupPercentage: -20,
      productIds: ["p1", "p2"],
      skipCostFloor: true,
    });
    expect(screen.getByText("Lowest sale price")).toBeTruthy();
    expect(screen.getAllByText("Dell OptiPlex 7020").length).toBeGreaterThan(0);
  });

  it("explains a missing permission instead of offering a retry", async () => {
    vi.spyOn(dealsService, "previewProducts").mockRejectedValue(
      new ApiError("Forbidden", 403, null),
    );
    renderCheck();

    expect(await screen.findByText(/needs permission to read markup rules/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
