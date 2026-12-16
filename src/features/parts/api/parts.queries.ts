import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { PRICE_AGE_QUERY_KEY } from "@/lib/utils/price-age";
import { refreshCatalogEditViews } from "@/lib/utils/catalog-edit-refresh";
import { BULK_PRICE_CONCURRENCY, runLimited } from "@/lib/utils/bulk-price";
import { partsService } from "./parts.service";
import type { PartCandidate } from "../utils/part-duplicates";
import type { AttachPartResult } from "../types/parts";
import { partTaxonomyService } from "./taxonomy.service";
import type {
  BulkCreatePartsDto,
  BulkEditPartsInput,
  BulkLinkPartsDto,
  CreatePartDto,
  CreatePartTypeDto,
  DeletePartImageDto,
  LinkPartDto,
  PartsListParams,
  ReorderPartsDto,
  UpdatePartDto,
  UpdatePartLinkDto,
} from "../types/parts";

// ── Query keys ─────────────────────────────────────────────────────────

export const partKeys = {
  all: ["parts"] as const,
  lists: () => [...partKeys.all, "list"] as const,
  list: (filters: PartsListParams) =>
    [...partKeys.lists(), filters] as const,
  detail: (id: string) => [...partKeys.all, "detail", id] as const,
  types: ["part-types"] as const,
  categories: ["part-categories"] as const,
  brands: ["part-brands"] as const,
  productParts: (productId: string) =>
    ["product-parts", productId] as const,
  /** The products one part is attached to. Keyed by the part's DB UUID. */
  partProducts: (partUuid: string) =>
    [...partKeys.all, "products-of-part", partUuid] as const,
  attachSearch: (q: string) =>
    [...partKeys.all, "attach-product-search", q] as const,
  bulkBatch: (batchId: string) =>
    [...partKeys.all, "bulk-batch", batchId] as const,
};

// ── Queries ────────────────────────────────────────────────────────────

export function useParts(
  filters: PartsListParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: partKeys.list(filters),
    queryFn: () => partsService.getParts(filters),
    placeholderData: keepPreviousData,
    ...options,
  });
}

export function usePart(partId?: string) {
  return useQuery({
    queryKey: partKeys.detail(partId || ""),
    queryFn: () => partsService.getPart(partId!),
    enabled: !!partId,
  });
}

export function usePartTypes() {
  return useQuery({
    queryKey: partKeys.types,
    queryFn: () => partsService.getPartTypes(),
  });
}

export function usePartCategories() {
  return useQuery({
    queryKey: partKeys.categories,
    queryFn: () => partTaxonomyService.getCategories(),
  });
}

export function usePartBrands() {
  return useQuery({
    queryKey: partKeys.brands,
    queryFn: () => partTaxonomyService.getBrands(),
  });
}

export function useProductParts(productId?: string) {
  return useQuery({
    queryKey: partKeys.productParts(productId || ""),
    queryFn: () => partsService.getProductParts(productId!),
    enabled: !!productId,
  });
}

// ── Part mutations ─────────────────────────────────────────────────────

export function useCreatePart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreatePartDto) => partsService.createPart(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

export function useUpdatePart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePartDto }) =>
      partsService.updatePart(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: partKeys.detail(variables.id),
      });
      refreshCatalogEditViews(queryClient);
    },
  });
}

export function useDeactivatePart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => partsService.deactivatePart(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

export function usePermanentlyDeletePart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => partsService.permanentlyDeletePart(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

export function useBulkEditParts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: BulkEditPartsInput) => partsService.bulkEditParts(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
      refreshCatalogEditViews(queryClient);
    },
  });
}

/**
 * "Price still correct" for parts. Refreshes lists and details (their
 * `priceCheckedAt` moved) and the dashboard's stale-price count.
 */
export function useConfirmPartPrices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => partsService.confirmPrices(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.all });
      queryClient.invalidateQueries({ queryKey: PRICE_AGE_QUERY_KEY });
    },
  });
}

export function useBulkDeleteParts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (partIds: string[]) => partsService.bulkDeleteParts(partIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

// ── Part image mutations ───────────────────────────────────────────────

export function useUploadPartImages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      partId,
      files,
      onProgress,
    }: {
      partId: string;
      files: File[];
      onProgress?: (completed: number, total: number) => void;
    }) => partsService.uploadPartImages(partId, files, onProgress),
    // Settle (not just success): one request per image, so a mid-batch failure
    // can still leave earlier images persisted — refetch to reflect reality.
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.detail(variables.partId),
      });
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

export function useDeletePartImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      partId,
      imageId,
      body,
    }: {
      partId: string;
      imageId: string;
      body: DeletePartImageDto;
    }) => partsService.deletePartImage(partId, imageId, body),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.detail(variables.partId),
      });
    },
  });
}

export function useSetPartPrimaryImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ partId, imageId }: { partId: string; imageId: string }) =>
      partsService.setPartPrimaryImage(partId, imageId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.detail(variables.partId),
      });
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

// ── Bulk create ────────────────────────────────────────────────────────

export function useBulkUploadPartImages() {
  return useMutation({
    mutationFn: (files: { file: File; key: string }[]) =>
      partsService.bulkUploadPartImages(files),
  });
}

export function useBulkCreateParts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: BulkCreatePartsDto) =>
      partsService.bulkCreateParts(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.lists() });
    },
  });
}

export function usePartBulkBatchStatus(batchId: string | null) {
  return useQuery({
    queryKey: partKeys.bulkBatch(batchId || ""),
    queryFn: () => partsService.getPartBulkBatchStatus(batchId!),
    enabled: !!batchId,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") return false;
      if (query.state.status === "error") return false;
      return 2000;
    },
  });
}

// ── Part type mutations (create only — PATCH/DELETE pending backend) ───

export function useCreatePartType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreatePartTypeDto) =>
      partsService.createPartType(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: partKeys.types });
    },
  });
}

// ── Product↔part link mutations ────────────────────────────────────────

export function useLinkPart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, data }: { productId: string; data: LinkPartDto }) =>
      partsService.linkPart(productId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.productParts(variables.productId),
      });
      queryClient.invalidateQueries({
        queryKey: partKeys.partProducts(variables.data.partId),
      });
    },
  });
}

export function useBulkLinkParts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      data,
    }: {
      productId: string;
      data: BulkLinkPartsDto;
    }) => partsService.bulkLinkParts(productId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.productParts(variables.productId),
      });
      queryClient.invalidateQueries({
        queryKey: [...partKeys.all, "products-of-part"],
      });
    },
  });
}

// ── One part, many products (the part details page) ────────────────

/** The products a part is attached to; `null` until backend ask 71 lands. */
export function usePartProducts(partUuid?: string) {
  return useQuery({
    queryKey: partKeys.partProducts(partUuid || ""),
    queryFn: () => partsService.getPartProducts(partUuid!),
    enabled: !!partUuid,
  });
}

/** Product search for the part page. Pass a debounced, trimmed query. */
export function useAttachProductSearch(q: string) {
  return useQuery({
    queryKey: partKeys.attachSearch(q),
    queryFn: () => partsService.searchProductsToAttach(q),
    enabled: q.length >= 2,
    placeholderData: keepPreviousData,
  });
}

/**
 * Attach one part to several products: one single-link call per product, a
 * few at a time for the backend's per-IP cap. Never rejects: the result says
 * which products were attached, skipped or failed.
 */
export function useAttachPartToProducts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      partUuid,
      productIds,
      checkFirst,
    }: {
      partUuid: string;
      productIds: string[];
      checkFirst: boolean;
    }): Promise<AttachPartResult> => {
      const settled = await runLimited(productIds, BULK_PRICE_CONCURRENCY, (id) =>
        partsService.attachPartToProduct(id, partUuid, checkFirst),
      );
      const result: AttachPartResult = { attached: [], skipped: [], failed: [] };
      settled.forEach((r, i) => {
        const productId = productIds[i];
        if (r.status === "rejected") result.failed.push({ productId, error: r.reason });
        else if (r.value === "skipped") result.skipped.push(productId);
        else result.attached.push(productId);
      });
      return result;
    },
    onSuccess: (result, variables) => {
      for (const id of result.attached) {
        queryClient.invalidateQueries({ queryKey: partKeys.productParts(id) });
      }
      queryClient.invalidateQueries({
        queryKey: partKeys.partProducts(variables.partUuid),
      });
    },
  });
}

/** Duplicate check before a create: existing parts that look like each new one. */
export function useFindPartDuplicates() {
  return useMutation({
    mutationFn: (candidates: readonly PartCandidate[]) =>
      partsService.findDuplicates(candidates),
  });
}

export function useReorderProductParts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      data,
    }: {
      productId: string;
      data: ReorderPartsDto;
    }) => partsService.reorderProductParts(productId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.productParts(variables.productId),
      });
    },
  });
}

export function useUpdateProductPartLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      partId,
      data,
    }: {
      productId: string;
      partId: string;
      data: UpdatePartLinkDto;
    }) => partsService.updateProductPartLink(productId, partId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.productParts(variables.productId),
      });
    },
  });
}

export function useUnlinkPart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, partId }: { productId: string; partId: string }) =>
      partsService.unlinkPart(productId, partId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: partKeys.productParts(variables.productId),
      });
      queryClient.invalidateQueries({
        queryKey: partKeys.partProducts(variables.partId),
      });
    },
  });
}

/**
 * Part details for the bulk price page, fetched a few at a time (the
 * backend's per-IP cap). Settled results: one failed load does not hide the rest.
 */
export function useBulkPriceParts(ids: string[]) {
  return useQuery({
    queryKey: [...partKeys.all, "bulk-price", ids] as const,
    queryFn: () => runLimited(ids, BULK_PRICE_CONCURRENCY, (id) => partsService.getPart(id)),
    enabled: ids.length > 0,
    refetchOnWindowFocus: false,
  });
}

/** One part's new base price, from the bulk price page. */
export function useSavePartPrice() {
  const queryClient = useQueryClient();
  return {
    save: (partId: string, price: number) => partsService.updatePart(partId, { price }),
    /** Refresh lists and details, but not the bulk page's own query. */
    refresh: () => {
      queryClient.invalidateQueries({
        queryKey: partKeys.all,
        predicate: (q) => q.queryKey[1] !== "bulk-price",
      });
      refreshCatalogEditViews(queryClient);
    },
  };
}
