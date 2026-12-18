// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dealKeys } from "../api/deals.queries";
import { dealsService } from "../api/deals.service";
import type { DealDetail, DealEditOutcome } from "../types/deals";
import { DealDetailView } from "./deal-detail-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth/use-permissions", () => ({
  usePermissions: () => ({ can: () => true }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const deal = {
  id: "d1",
  dealId: "DEAL-7E6EBE8A",
  name: "FLASH DECEMBER SALES",
  status: "ACTIVE",
  startsAt: null,
  expiresAt: null,
  allowCouponStacking: false,
  notes: null,
  createdByStaffId: "s1",
  createdAt: "2026-12-01T09:00:00Z",
  updatedAt: "2026-12-08T09:00:00Z",
  targets: [
    { entityType: "product", productId: "a", markupPercentage: -27.3, notes: "HP M32f" },
    { entityType: "product", productId: "n", markupPercentage: -20, notes: "Lenovo 100 Wireless" },
  ],
  // Three rules made, one cancelled by the edit: two are live.
  productRuleCount: 3,
  partRuleCount: 0,
  rules: {
    products: [
      { id: "r1", markupPercentage: -27.3, isActive: true, productId: "a" },
      { id: "r2", markupPercentage: -20, isActive: true, productId: "n" },
      { id: "r3", markupPercentage: -27.3, isActive: false, productId: "o" },
    ],
    parts: [],
  },
} as unknown as DealDetail;

function renderPanel(outcome?: DealEditOutcome, subject: DealDetail = deal) {
  vi.spyOn(dealsService, "getDeal").mockResolvedValue(subject);
  vi.spyOn(dealsService, "getCategories").mockResolvedValue([]);
  vi.spyOn(dealsService, "getBrands").mockResolvedValue([]);
  vi.spyOn(dealsService, "getPartTypes").mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (outcome) client.setQueryData(dealKeys.editResult("d1"), outcome);
  return render(
    <QueryClientProvider client={client}>
      <DealDetailView dealId="d1" others={[]} now={Date.parse("2026-12-08T10:00:00Z")} />
    </QueryClientProvider>,
  );
}

describe("DealDetailView on a running deal", () => {
  it("offers Edit beside End, and counts only the live rules", async () => {
    renderPanel();
    expect(await screen.findByRole("link", { name: /Edit/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /End deal/ })).toBeTruthy();
    expect(screen.getByText("2 of 2")).toBeTruthy();
  });

  it("marks each row by what the edit did and lists a removal that failed", async () => {
    renderPanel({
      results: [
        { index: 0, entityType: "product", action: "unchanged", success: true },
        {
          index: 1,
          entityType: "product",
          action: "added",
          success: false,
          error: "DEAL_TARGET_SCOPE_TAKEN: another deal covers this product",
        },
        {
          index: 0,
          entityType: "product",
          action: "removed",
          success: false,
          error: "rule locked",
        },
      ],
      targetsFailed: 2,
      previousTargets: [
        { entityType: "product", productId: "o", markupPercentage: -27.3, notes: "HP Omen 16" },
      ],
    });

    expect(await screen.findByText("2 changes from your last edit did not apply")).toBeTruthy();
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByText("Not added")).toBeTruthy();
    expect(screen.getByText(/another deal covers this product/)).toBeTruthy();
    expect(screen.getByText(/Still on sale: HP Omen 16/)).toBeTruthy();
  });
});

describe("DealDetailView on an ended deal", () => {
  it("offers Run again in place of Edit and End", async () => {
    renderPanel(undefined, { ...deal, status: "ENDED" });
    const runAgain = await screen.findByRole("link", { name: /Run again/ });
    expect(runAgain.getAttribute("href")).toBe("/pricing/deals/new?from=d1");
    expect(screen.queryByRole("link", { name: /Edit/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /End deal/ })).toBeNull();
  });
});
