"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { CatalogPart, CatalogProduct } from "@/types/catalog-item";

// In `lib/` because the uploader page and the order page both open the
// quick-look sheet, and features may not import from each other.

/** One product's full record, fetched when the item sheet opens on it. */
export function useCatalogProduct(id: string | null) {
  return useQuery({
    queryKey: ["catalog-item", "product", id ?? ""],
    queryFn: () => api.get<CatalogProduct>(`${API_ENDPOINTS.products.base}/${id}`),
    enabled: !!id,
    staleTime: 1000 * 60,
  });
}

/** One part's full record, fetched when the item sheet opens on it. */
export function useCatalogPart(id: string | null) {
  return useQuery({
    queryKey: ["catalog-item", "part", id ?? ""],
    queryFn: () => api.get<CatalogPart>(API_ENDPOINTS.products.parts.detail(id!)),
    enabled: !!id,
    staleTime: 1000 * 60,
  });
}
