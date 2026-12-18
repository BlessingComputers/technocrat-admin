// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dealsService } from "../api/deals.service";
import type { DealDetail } from "../types/deals";
import { DealFormView } from "./deal-form-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth/use-permissions", () => ({
  usePermissions: () => ({ can: () => true }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ended = {
  id: "d1",
  dealId: "DEAL-7E6EBE8A",
  name: "FLASH DECEMBER SALES",
  status: "ENDED",
  startsAt: null,
  expiresAt: "2026-12-10T18:00:00Z",
  allowCouponStacking: true,
  notes: "Year-end push",
  createdByStaffId: "s1",
  createdAt: "2026-12-01T09:00:00Z",
  updatedAt: "2026-12-10T18:05:00Z",
  targets: [
    { entityType: "product", productId: "a", markupPercentage: -20, notes: "HP M32f" },
    { entityType: "product", productId: "n", markupPercentage: -20, notes: "Lenovo 100 Wireless" },
  ],
} as unknown as DealDetail;

function renderCopy() {
  vi.spyOn(dealsService, "getCategories").mockResolvedValue([]);
  vi.spyOn(dealsService, "getBrands").mockResolvedValue([]);
  vi.spyOn(dealsService, "getPartTypes").mockResolvedValue([]);
  vi.spyOn(dealsService, "getProductMarkupRules").mockResolvedValue([]);
  vi.spyOn(dealsService, "getPartMarkupRules").mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DealFormView copyOf={ended} />
    </QueryClientProvider>,
  );
}

describe("DealFormView running an ended deal again", () => {
  it("fills the form from the old deal but leaves the end time empty", () => {
    const { container } = renderCopy();
    expect(screen.getByText("Run deal again")).toBeTruthy();
    expect(screen.getByDisplayValue("FLASH DECEMBER SALES")).toBeTruthy();
    expect(screen.getByDisplayValue("Year-end push")).toBeTruthy();
    expect(screen.getByText("HP M32f")).toBeTruthy();
    expect(screen.getByText("Lenovo 100 Wireless")).toBeTruthy();
    const endsAt = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
    expect(endsAt?.value).toBe("");
  });

  it("saves a new draft and never edits the ended deal", async () => {
    const create = vi
      .spyOn(dealsService, "createDeal")
      .mockResolvedValue({ ...ended, id: "d2", status: "DRAFT" });
    const update = vi.spyOn(dealsService, "updateDeal");
    renderCopy();

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const body = create.mock.calls[0][0];
    expect(body.name).toBe("FLASH DECEMBER SALES");
    expect(body.allowCouponStacking).toBe(true);
    expect(body.expiresAt).toBeUndefined();
    expect(body.targets.map((t) => [t.productId, t.markupPercentage])).toEqual([
      ["a", -20],
      ["n", -20],
    ]);
    expect(update).not.toHaveBeenCalled();
  });
});
