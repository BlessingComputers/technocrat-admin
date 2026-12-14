import type { ProductCategory } from "../types/products";

/**
 * A product carries exactly ONE category foreign key. A subcategory is just a
 * Category row with a `parentId`, so a product filed under "Workstations" comes
 * back with `categoryId` pointing at Workstations and no parent link anywhere in
 * the payload. Splitting that flat id back into the parent/child pair the UI
 * shows can only be done against the category tree from `useCategories()`.
 */
export interface CategorySplit {
  /** Top-level category. Undefined until the tree has loaded. */
  parent?: ProductCategory;
  /** Only set when `categoryId` pointed at a subcategory. */
  child?: ProductCategory;
}

/** Children come back as full objects; the type also allows bare ids. */
export function childCategories(category: ProductCategory): ProductCategory[] {
  return (category.children ?? []).filter(
    (child): child is ProductCategory => typeof child !== "string",
  );
}

/**
 * Resolve a product's flat `categoryId` into the parent + subcategory pair.
 *
 * Returns an empty split while the tree is still loading, so callers can tell
 * "not resolved yet" from "resolved to a top-level category" and avoid latching
 * a half-loaded answer.
 */
export function splitCategoryId(
  categoryId: string | undefined,
  categories: ProductCategory[],
): CategorySplit {
  if (!categoryId || categories.length === 0) return {};

  for (const category of categories) {
    if (category.id === categoryId) return { parent: category };

    const child = childCategories(category).find((c) => c.id === categoryId);
    if (child) return { parent: category, child };
  }

  // Filed under a category the tree doesn't list (inactive, or deeper than the
  // two levels this endpoint returns). Better to report nothing than to guess.
  return {};
}

/**
 * Find a category anywhere in the two-level tree by slug. A catalogue link
 * from a product page can carry a subcategory's slug, which the top-level
 * list alone doesn't hold; `parent` is set only when the match is a child.
 */
export function findCategoryBySlug(
  slug: string | undefined,
  categories: ProductCategory[],
): { category: ProductCategory; parent?: ProductCategory } | undefined {
  if (!slug) return undefined;

  for (const category of categories) {
    if (category.slug === slug) return { category };

    const child = childCategories(category).find((c) => c.slug === slug);
    if (child) return { category: child, parent: category };
  }

  return undefined;
}

/** One top-level category and the subcategories shown under it. */
export interface CategoryTreeNode {
  category: ProductCategory;
  children: ProductCategory[];
}

const matches = (category: ProductCategory, needle: string) =>
  category.name.toLowerCase().includes(needle) ||
  category.slug.toLowerCase().includes(needle);

/**
 * The staff tree, filtered by a search text on name or slug.
 *
 * A matching category keeps all its subcategories, so staff see what sits
 * under it. A matching subcategory keeps its parent row, so it never shows
 * without context. Blank text returns every top-level category.
 */
export function filterCategoryTree(
  categories: ProductCategory[],
  query: string,
): CategoryTreeNode[] {
  const needle = query.trim().toLowerCase();
  const nodes = categories
    .filter((category) => !category.parentId)
    .map((category) => ({ category, children: childCategories(category) }));
  if (!needle) return nodes;

  return nodes.flatMap((node) => {
    if (matches(node.category, needle)) return [node];
    const children = node.children.filter((child) => matches(child, needle));
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** Moves the id at `from` to `to`; returns the same array when nothing moves. */
export function moveId(ids: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) {
    return ids;
  }
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Body for `PATCH /categories/:id/subcategories/reorder`. Every subcategory of
 * the parent gets its position as `sortOrder`, because most rows share the
 * default 0 and a partial list would leave ties the backend sorts at random.
 */
export function toReorderPayload(
  ids: string[],
): { subId: string; sortOrder: number }[] {
  return ids.map((subId, sortOrder) => ({ subId, sortOrder }));
}

/** True when both lists hold the same ids, in any order. */
export function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}
