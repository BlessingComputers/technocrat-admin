import { describe, expect, it } from "vitest";
import { resolveContactPhone } from "./contact-phone";

describe("resolveContactPhone", () => {
  it("prefers the phone the order carries for the customer", () => {
    expect(
      resolveContactPhone({
        orderCustomerPhone: "08011111111",
        profilePhone: "08022222222",
        shippingPhone: "08033333333",
      }),
    ).toEqual({ phone: "08011111111", source: "profile" });
  });

  it("falls back to the customer record when the order has none", () => {
    // Gateway orders carry only a customer id, so the record is the only
    // place the profile phone can come from.
    expect(
      resolveContactPhone({ profilePhone: "08022222222", shippingPhone: "08033333333" }),
    ).toEqual({ phone: "08022222222", source: "profile" });
  });

  it("uses the delivery address phone when the profile has none", () => {
    expect(
      resolveContactPhone({
        orderCustomerPhone: null,
        profilePhone: "  ",
        shippingPhone: "08033333333",
        billingPhone: "08044444444",
      }),
    ).toEqual({ phone: "08033333333", source: "delivery address" });
  });

  it("uses the billing address phone last", () => {
    expect(
      resolveContactPhone({ shippingPhone: "", billingPhone: "08044444444" }),
    ).toEqual({ phone: "08044444444", source: "billing address" });
  });

  it("returns null when no number exists anywhere", () => {
    expect(resolveContactPhone({})).toBeNull();
  });
});
