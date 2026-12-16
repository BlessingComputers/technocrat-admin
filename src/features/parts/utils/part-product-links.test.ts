import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/error";
import type { PartsByCategory } from "../types/parts";
import { attachSummary, isPartOnProduct, isRouteMissing } from "./part-product-links";

const embed = (partId: string) =>
  ({ linkId: null, compatNote: null, sortOrder: 0, part: { id: partId } }) as never;

describe("isPartOnProduct", () => {
  const groups = {
    Battery: [embed("p1")],
    Charger: [embed("p2"), embed("p3")],
  } as unknown as PartsByCategory;

  it("finds the part in any group", () => {
    expect(isPartOnProduct(groups, "p3")).toBe(true);
  });
  it("is false for a part the product does not have", () => {
    expect(isPartOnProduct(groups, "p9")).toBe(false);
  });
  it("is false for an empty or missing list", () => {
    expect(isPartOnProduct({}, "p1")).toBe(false);
    expect(isPartOnProduct(undefined, "p1")).toBe(false);
  });
});

describe("isRouteMissing", () => {
  it("is true for the backend's unknown-route 404", () => {
    const err = new ApiError("Route not found: GET /x", 404, {
      success: false,
      message: "Route not found: GET /api/v1/products/parts/abc/products",
    });
    expect(isRouteMissing(err)).toBe(true);
  });
  it("is false for a missing part", () => {
    const err = new ApiError("Part not found", 404, {
      code: "PART_NOT_FOUND",
      message: "Part not found",
    });
    expect(isRouteMissing(err)).toBe(false);
  });
  it("is false for other statuses and non-API errors", () => {
    expect(isRouteMissing(new ApiError("x", 500, { message: "Route not found" }))).toBe(false);
    expect(isRouteMissing(new Error("Route not found"))).toBe(false);
  });
});

describe("attachSummary", () => {
  it("reports a clean run as success", () => {
    expect(attachSummary({ attached: ["a", "b"], skipped: [], failed: [] })).toEqual({
      kind: "success",
      message: "Attached to 2 products.",
    });
  });
  it("names skipped products", () => {
    expect(attachSummary({ attached: ["a"], skipped: ["b", "c"], failed: [] })).toEqual({
      kind: "success",
      message: "Attached to 1 product. Skipped 2 products that already had this part.",
    });
  });
  it("reports failures as an error", () => {
    const out = attachSummary({
      attached: [],
      skipped: [],
      failed: [{ productId: "a", error: new Error("x") }],
    });
    expect(out).toEqual({ kind: "error", message: "1 product failed." });
  });
});
