import { describe, expect, it } from "vitest";
import type { ProductCategory } from "../types/products";
import {
  filterCategoryTree,
  findCategoryBySlug,
  moveId,
  sameIdSet,
  toReorderPayload,
} from "./category-tree";

const cat = (id: string, slug: string, children?: ProductCategory[]) =>
  ({ id, name: slug.toUpperCase(), slug, children }) as unknown as ProductCategory;

const workstations = cat("c2", "workstations");
const tree = [cat("c1", "laptops"), cat("c3", "desktops", [workstations])];

describe("findCategoryBySlug", () => {
  it("finds a top-level category with no parent", () => {
    expect(findCategoryBySlug("laptops", tree)).toEqual({
      category: tree[0],
    });
  });

  it("finds a subcategory with its parent", () => {
    expect(findCategoryBySlug("workstations", tree)).toEqual({
      category: workstations,
      parent: tree[1],
    });
  });

  it("returns undefined for an unknown slug or no slug", () => {
    expect(findCategoryBySlug("phones", tree)).toBeUndefined();
    expect(findCategoryBySlug(undefined, tree)).toBeUndefined();
  });
});

describe("filterCategoryTree", () => {
  const gaming = cat("s1", "gaming-laptops");
  const business = cat("s2", "business-laptops");
  const laptops = cat("t1", "laptops", [gaming, business]);
  const printers = cat("t2", "printers");
  const nested = { ...gaming, parentId: "t1" } as ProductCategory;
  const all = [laptops, printers, nested];

  it("returns every top-level category for a blank search", () => {
    const nodes = filterCategoryTree(all, "  ");
    expect(nodes.map((n) => n.category.id)).toEqual(["t1", "t2"]);
    expect(nodes[0].children).toEqual([gaming, business]);
  });

  it("keeps all children when the parent matches", () => {
    const nodes = filterCategoryTree(all, "LAPTOPS");
    expect(nodes).toHaveLength(1);
    expect(nodes[0].children).toEqual([gaming, business]);
  });

  it("keeps the parent row of a matching child, without its other children", () => {
    const nodes = filterCategoryTree([cat("t1", "computers", [gaming, business]), printers], "gaming");
    expect(nodes).toEqual([
      { category: expect.objectContaining({ id: "t1" }), children: [gaming] },
    ]);
  });

  it("returns nothing when no row matches", () => {
    expect(filterCategoryTree(all, "phones")).toEqual([]);
  });
});

describe("moveId and toReorderPayload", () => {
  it("moves an id down and up", () => {
    expect(moveId(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveId(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it("returns the same array for an out-of-range or no-op move", () => {
    const ids = ["a", "b"];
    expect(moveId(ids, 0, 0)).toBe(ids);
    expect(moveId(ids, 1, 2)).toBe(ids);
    expect(moveId(ids, -1, 0)).toBe(ids);
  });

  it("numbers every id by its position", () => {
    expect(toReorderPayload(["b", "a"])).toEqual([
      { subId: "b", sortOrder: 0 },
      { subId: "a", sortOrder: 1 },
    ]);
  });

  it("compares id sets without order", () => {
    expect(sameIdSet(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameIdSet(["a", "b"], ["a", "c"])).toBe(false);
    expect(sameIdSet(["a"], ["a", "b"])).toBe(false);
  });
});
