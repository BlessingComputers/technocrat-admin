// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ProductCategory } from "../../types/products";

const { TREE, mutation } = vi.hoisted(() => {
  const sub = (
    id: string,
    name: string,
    extra: Partial<ProductCategory> = {},
  ) =>
    ({
      id,
      name,
      slug: name.toLowerCase().replace(/ /g, "-"),
      isActive: true,
      productCount: 3,
      parentId: "parent",
      ...extra,
    }) as ProductCategory;

  const TREE: ProductCategory[] = [
    {
      id: "laptops",
      name: "Laptops",
      slug: "laptops",
      isActive: true,
      subtreeProductCount: 412,
      partCount: 30,
      children: [
        sub("gaming", "Gaming Laptops"),
        sub("business", "Business Laptops"),
      ],
    },
    {
      id: "printers",
      name: "Printers",
      slug: "printers",
      isActive: true,
      subtreeProductCount: 0,
      children: [sub("laser", "Laser Printers", { isActive: false })],
    },
  ];

  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  return { TREE, mutation };
});

vi.mock("../../api/products.queries", () => ({
  useStaffCategoryTree: () => ({ data: TREE, isLoading: false }),
  useCreateCategory: mutation,
  useUpdateCategory: mutation,
  useDeleteCategory: mutation,
  useCreateSubcategory: mutation,
  useUpdateSubcategory: mutation,
  useDeleteSubcategory: mutation,
  useMoveCategory: mutation,
  useReorderSubcategories: mutation,
  // Used by the banner sheet, which stays closed in these tests.
  useCategoryDetail: () => ({ data: undefined, isLoading: false }),
  useDeleteCategoryBanner: mutation,
  useSetPrimaryCategoryBanner: mutation,
  useUploadCategoryBanners: mutation,
}));

import { CategoriesPanel } from "./categories-panel";

describe("CategoriesPanel tree", () => {
  it("shows every subcategory under its category without a click", () => {
    render(<CategoriesPanel />);
    const laptops = screen.getByRole("list", {
      name: "Subcategories of Laptops",
    });
    expect(within(laptops).getByText("Gaming Laptops")).toBeTruthy();
    expect(within(laptops).getByText("Business Laptops")).toBeTruthy();
    expect(screen.getByText("2 categories · 3 subcategories")).toBeTruthy();
    expect(screen.getByText("412 products · 30 parts")).toBeTruthy();
  });

  it("marks a hidden subcategory", () => {
    render(<CategoriesPanel />);
    const printers = screen.getByRole("list", {
      name: "Subcategories of Printers",
    });
    expect(within(printers).getByText("Hidden")).toBeTruthy();
  });

  it("closes one category and then all of them", () => {
    render(<CategoriesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Close Laptops" }));
    expect(screen.queryByText("Gaming Laptops")).toBeNull();
    expect(screen.getByText("Laser Printers")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Collapse all/ }));
    expect(screen.queryByText("Laser Printers")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Expand all/ }));
    expect(screen.getByText("Gaming Laptops")).toBeTruthy();
  });

  it("filters by search and keeps the parent of a matching subcategory", () => {
    render(<CategoriesPanel />);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "gaming" },
    });
    expect(screen.getByText("Laptops")).toBeTruthy();
    expect(screen.getByText("Gaming Laptops")).toBeTruthy();
    expect(screen.queryByText("Business Laptops")).toBeNull();
    expect(screen.queryByText("Printers")).toBeNull();
    // A drag needs the whole group, so the handles go while a search runs.
    expect(
      screen.queryByRole("button", { name: /Drag to reorder/ }),
    ).toBeNull();

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "phones" },
    });
    expect(screen.getByText(/No category or subcategory matches/)).toBeTruthy();
  });

  it("shows drag handles only in groups with more than one subcategory", () => {
    render(<CategoriesPanel />);
    expect(
      screen.getAllByRole("button", { name: /Drag to reorder/ }),
    ).toHaveLength(2);
  });
});
