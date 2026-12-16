"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toFxFilter } from "@/lib/utils/fx-link";
import { toPriceAgeDays } from "@/lib/utils/price-age";
import type { ProductsListParams } from "../types/products";

/**
 * URL-state for the product browse view (`/catalogues/all`). Per ADR-0005, filter,
 * sort, and pagination state live in the URL — deep-linkable, reload-safe, and
 * back/forward-aware — not in local state or a store.
 *
 * History policy (see ADR-0010 handoff): the search box updates the URL with
 * `replace` (debounced) so typing doesn't spam history; every other change
 * (filter, sort, page) uses `push` so Back steps through deliberate actions.
 * Any change except `setPage` resets to page 1.
 */
const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_LIMIT = 20;
/** Rows-per-page choices offered in the table footer. */
const ALLOWED_LIMITS = [20, 50, 100];
const DEFAULT_SORT_KEY = "newest";
const DEFAULT_SORT_DIR: "asc" | "desc" = "desc";

type Tab = NonNullable<ProductsListParams["tab"]>;
type SortDir = "asc" | "desc";

/** The backend can only sort price age oldest-first, so the sort never flips. */
export const ASC_ONLY_SORTS = new Set(["priceChecked"]);

/** Accept only a real `YYYY-MM-DD` day from the URL. */
function toDay(value: string | null): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return Number.isNaN(new Date(`${value}T00:00:00`).getTime()) ? undefined : value;
}

/** `?parts=1` → true, `?parts=0` → false, anything else → no filter. */
function toHasParts(value: string | null): boolean | undefined {
  if (value === "1") return true;
  if (value === "0") return false;
  return undefined;
}

function toInt(value: string | null): number | undefined {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Parse the URL query into resolved list params (defaults applied). */
function parseParams(sp: URLSearchParams): ProductsListParams {
  const tab = sp.get("tab") as Tab | null;
  const stock = sp.get("stock") as ProductsListParams["stock"] | null;
  const dir = sp.get("dir");
  // Allow-list the page size: it goes straight into a backend query param, and
  // an arbitrary `?limit=100000` is a denial-of-service handed to the caller.
  const limit = toInt(sp.get("limit"));

  return {
    page: toInt(sp.get("page")) ?? 1,
    limit: limit && ALLOWED_LIMITS.includes(limit) ? limit : DEFAULT_LIMIT,
    search: sp.get("search") || undefined,
    category: sp.get("category") || undefined,
    brand: sp.get("brand") || undefined,
    stock: stock || undefined,
    tab: tab && tab !== "all" ? tab : undefined,
    condition: sp.get("condition") || undefined,
    minPrice: toInt(sp.get("minPrice")),
    maxPrice: toInt(sp.get("maxPrice")),
    isFeatured: sp.get("featured") === "1" ? true : undefined,
    priceAge: toPriceAgeDays(toInt(sp.get("priceAge"))),
    fx: toFxFilter(sp.get("fx")),
    hasParts: toHasParts(sp.get("parts")),
    createdFrom: toDay(sp.get("createdFrom")),
    createdTo: toDay(sp.get("createdTo")),
    sortKey: sp.get("sort") || DEFAULT_SORT_KEY,
    sortDir: dir === "asc" || dir === "desc" ? dir : DEFAULT_SORT_DIR,
  };
}

/** Serialize params back to a query string, omitting defaults for clean URLs. */
function toQueryString(params: ProductsListParams): string {
  const sp = new URLSearchParams();
  if (params.search) sp.set("search", params.search);
  if (params.category) sp.set("category", params.category);
  if (params.brand) sp.set("brand", params.brand);
  if (params.stock) sp.set("stock", params.stock);
  if (params.tab && params.tab !== "all") sp.set("tab", params.tab);
  if (params.condition) sp.set("condition", params.condition);
  if (params.minPrice != null) sp.set("minPrice", String(params.minPrice));
  if (params.maxPrice != null) sp.set("maxPrice", String(params.maxPrice));
  if (params.isFeatured) sp.set("featured", "1");
  if (params.priceAge) sp.set("priceAge", String(params.priceAge));
  if (params.fx) sp.set("fx", params.fx);
  if (params.hasParts != null) sp.set("parts", params.hasParts ? "1" : "0");
  if (params.createdFrom) sp.set("createdFrom", params.createdFrom);
  if (params.createdTo) sp.set("createdTo", params.createdTo);
  if (params.sortKey && params.sortKey !== DEFAULT_SORT_KEY)
    sp.set("sort", params.sortKey);
  if (params.sortDir && params.sortDir !== DEFAULT_SORT_DIR)
    sp.set("dir", params.sortDir);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  if (params.limit && params.limit !== DEFAULT_LIMIT)
    sp.set("limit", String(params.limit));
  return sp.toString();
}

export function useProductFilters() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const params = useMemo(
    () => parseParams(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );

  // The search box is controlled locally so typing is instant; a debounced timer
  // mirrors it into the URL (replace). `synced` records the URL value the box was
  // last reconciled with, so an external URL change (back/forward, reset) is
  // picked up during render — the documented "adjust state when a prop changes"
  // pattern, which avoids a setState-in-effect.
  const [searchBox, setSearchBox] = useState(() => ({
    value: params.search ?? "",
    synced: params.search ?? "",
  }));
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const urlSearch = params.search ?? "";
  if (searchBox.synced !== urlSearch) {
    setSearchBox({ value: urlSearch, synced: urlSearch });
  }
  const searchInput = searchBox.value;

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  // Update the URL with the native History API (Next syncs `useSearchParams`
  // with pushState/replaceState). Unlike `router.push`, this does NOT trigger an
  // RSC navigation, so the URL — and the `params` this hook derives from it —
  // change *synchronously*. The list is client-fetched (TanStack Query keyed on
  // those params), so the fetch fires immediately instead of the navigation
  // blocking on a server round-trip until data is ready.
  const commit = useCallback(
    (next: ProductsListParams, mode: "push" | "replace") => {
      const qs = toQueryString(next);
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [pathname],
  );

  const setFilter = useCallback(
    (patch: Partial<ProductsListParams>) =>
      commit({ ...params, ...patch, page: 1 }, "push"),
    [commit, params],
  );

  const setSearch = useCallback(
    (value: string) => {
      setSearchBox((s) => ({ ...s, value }));
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        commit({ ...params, search: value || undefined, page: 1 }, "replace");
      }, SEARCH_DEBOUNCE_MS);
    },
    [commit, params],
  );

  const setPage = useCallback(
    (page: number) => commit({ ...params, page }, "push"),
    [commit, params],
  );

  // Changing the page size changes which rows page 1 holds, so it resets to 1
  // rather than stranding the operator on a page that no longer exists.
  const setLimit = useCallback(
    (limit: number) => commit({ ...params, limit, page: 1 }, "push"),
    [commit, params],
  );

  const setSort = useCallback(
    (key: string) => {
      const nextDir: SortDir = ASC_ONLY_SORTS.has(key)
        ? "asc"
        : params.sortKey === key
          ? params.sortDir === "asc"
            ? "desc"
            : "asc"
          : "asc";
      commit({ ...params, sortKey: key, sortDir: nextDir, page: 1 }, "push");
    },
    [commit, params],
  );

  const reset = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Let the URL change flow back through `params.search` → render-time
    // reconciliation clears the box (avoids a flash that restores old text).
    window.history.pushState(null, "", pathname);
  }, [pathname]);

  return {
    params,
    searchInput,
    setFilter,
    setSearch,
    setPage,
    setLimit,
    setSort,
    reset,
  };
}
