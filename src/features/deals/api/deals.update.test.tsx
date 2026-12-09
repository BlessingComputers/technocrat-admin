// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DealTarget, DealUpdateResponse } from "../types/deals";
import { dealKeys, useUpdateDeal } from "./deals.queries";
import { dealsService } from "./deals.service";

afterEach(() => vi.restoreAllMocks());

const before: DealTarget[] = [
  { entityType: "product", productId: "a", markupPercentage: -20 },
  { entityType: "product", productId: "b", markupPercentage: -20 },
];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useUpdateDeal(), { wrapper });
  return { client, result };
}

describe("useUpdateDeal", () => {
  it("parks a running deal's per-target results with the old targets, and drops the start result", async () => {
    vi.spyOn(dealsService, "updateDeal").mockResolvedValue({
      id: "d1",
      status: "ACTIVE",
      targets: [before[0]],
      results: [
        { index: 0, entityType: "product", action: "unchanged", success: true },
        { index: 1, entityType: "product", action: "removed", success: false, error: "locked" },
      ],
      targetsFailed: 1,
    } as unknown as DealUpdateResponse);
    const { client, result } = setup();
    client.setQueryData(dealKeys.startResult("d1"), { results: [] });
    const invalidate = vi.spyOn(client, "invalidateQueries");

    await act(() =>
      result.current.mutateAsync({
        id: "d1",
        data: { targets: [before[0]] },
        previousTargets: before,
      }),
    );

    expect(client.getQueryData(dealKeys.editResult("d1"))).toEqual({
      results: expect.any(Array),
      targetsFailed: 1,
      ruleTermsError: undefined,
      previousTargets: before,
    });
    expect(client.getQueryData(dealKeys.startResult("d1"))).toBeUndefined();
    // Prices moved: the Markup lists refresh, as on start and end.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["markup-rules"] });
  });

  it("parks nothing for a draft edit, which moves no price", async () => {
    vi.spyOn(dealsService, "updateDeal").mockResolvedValue({
      id: "d1",
      status: "DRAFT",
      targets: before,
    } as unknown as DealUpdateResponse);
    const { client, result } = setup();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    await act(() => result.current.mutateAsync({ id: "d1", data: { name: "x" } }));

    expect(client.getQueryData(dealKeys.editResult("d1"))).toBeUndefined();
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["markup-rules"] });
  });
});
