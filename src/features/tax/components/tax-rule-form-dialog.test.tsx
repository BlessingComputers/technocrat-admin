// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AnyTaxRule } from "../types/tax";
import { TaxRuleFormDialog } from "./tax-rule-form-dialog";

afterEach(cleanup);

const GOOGLE_WARNING = /Google Shopping keeps showing the old price/;

function renderDialog(initial: AnyTaxRule | null) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TaxRuleFormDialog
        isOpen
        onOpenChange={() => {}}
        kind="product"
        initial={initial}
        categories={[]}
        brands={[]}
        partTypes={[]}
        onSubmit={() => {}}
        isSubmitting={false}
      />
    </QueryClientProvider>,
  );
}

function rule(isActive: boolean) {
  return {
    id: "r1",
    ruleId: "TAX-1",
    categoryId: "c1",
    category: { id: "c1", name: "Laptops" },
    rate: "7.5",
    isActive,
  } as unknown as AnyTaxRule;
}

describe("tax rule dialog: Google price warning", () => {
  it("warns when a new rule is created active", () => {
    renderDialog(null);
    expect(screen.getByText(GOOGLE_WARNING)).toBeTruthy();
  });

  it("does not warn when an active rule is edited", () => {
    renderDialog(rule(true));
    expect(screen.queryByText(GOOGLE_WARNING)).toBeNull();
  });

  it("warns only after an inactive rule is switched on", () => {
    renderDialog(rule(false));
    expect(screen.queryByText(GOOGLE_WARNING)).toBeNull();
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByText(GOOGLE_WARNING)).toBeTruthy();
  });
});
