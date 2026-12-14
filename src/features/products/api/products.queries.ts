import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { getErrorMessage } from "@/lib/api/error-message";
import { PRICE_AGE_QUERY_KEY } from "@/lib/utils/price-age";
import { refreshCatalogEditViews } from "@/lib/utils/catalog-edit-refresh";
import { BULK_PRICE_CONCURRENCY, runLimited } from "@/lib/utils/bulk-price";
import { productsService } from "./products.service";
import { refreshStorefront } from "./storefront-revalidate.client";
import type {
  BrandInput,
  BulkEditProductsInput,
  CategoryInput,
  CreateProductDto,
  NewProductImage,
  ProductImageMeta,
  ProductsListParams,
  UpdateProductDto,
  UploadedImageMeta,
} from "../types/products";

// ── Query keys ─────────────────────────────────────────────────────────

export const productKeys = {
  all: ["products"] as const,
  lists: () => [...productKeys.all, "list"] as const,
  list: (filters: ProductsListParams) =>
    [...productKeys.lists(), filters] as const,
  detail: (id: string) => [...productKeys.all, "detail", id] as const,
  bulkBatch: (batchId: string) =>
    [...productKeys.all, "bulk-batch", batchId] as const,
  categories: ["product-categories"] as const,
  categoryDetail: (id: string) =>
    ["product-categories", "detail", id] as const,
  subcategories: ["product-subcategories"] as const,
  brands: ["product-brands"] as const,
};

// ── Queries ────────────────────────────────────────────────────────────

export function useProducts(
  filters: ProductsListParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: productKeys.list(filters),
    queryFn: () => productsService.getProducts(filters),
    placeholderData: keepPreviousData, // avoid flicker between pages/filters
    ...options,
  });
}

export function useProduct(productId?: string) {
  return useQuery({
    queryKey: productKeys.detail(productId || ""),
    queryFn: () => productsService.getProduct(productId!),
    enabled: !!productId,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: productKeys.categories,
    queryFn: () => productsService.getCategories(),
  });
}

/**
 * The whole category tree for the Brands & Categories page, hidden rows
 * included. The product forms keep `useCategories`, which lists active rows
 * only. The key sits under `productKeys.categories`, so every category
 * mutation that refreshes the tree refreshes this one too.
 */
export function useStaffCategoryTree() {
  return useQuery({
    queryKey: [...productKeys.categories, "staff-tree"],
    queryFn: () => productsService.getCategories({ includeInactive: true }),
  });
}

/**
 * One category, with its banner gallery.
 *
 * Separate from `useCategories` on purpose: the tree that hook returns omits
 * `banners` on every node, so the panel cannot show a gallery from the list it
 * has already loaded.
 */
export function useCategoryDetail(categoryId: string) {
  return useQuery({
    queryKey: productKeys.categoryDetail(categoryId),
    queryFn: () => productsService.getCategoryById(categoryId),
    enabled: Boolean(categoryId),
  });
}

export function useSubcategories(
  categoryId: string,
  params?: { includeInactive?: boolean; depth?: 1 | 2 | 3 },
) {
  return useQuery({
    queryKey: [...productKeys.subcategories, categoryId, params],
    queryFn: () => productsService.getSubcategories(categoryId, params),
    enabled: !!categoryId,
  });
}

export function useBrands() {
  return useQuery({
    queryKey: productKeys.brands,
    queryFn: () => productsService.getBrands(),
  });
}

export function useBulkBatchStatus(batchId: string | null) {
  return useQuery({
    queryKey: productKeys.bulkBatch(batchId || ""),
    queryFn: () => productsService.getBulkBatchStatus(batchId!),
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

// ── Mutations ──────────────────────────────────────────────────────────

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      data,
      images,
      onProgress,
    }: {
      data: CreateProductDto;
      /** Queued in the form; travel with the create request where they fit. */
      images?: NewProductImage[];
      onProgress?: (completed: number, total: number) => void;
    }) => productsService.createProduct(data, images, onProgress),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateProductDto;
    }) => productsService.updateProduct(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.id),
      });
      refreshCatalogEditViews(queryClient);
    },
  });
}

export function useUpdateProductStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      productsService.updateProductStatus(id, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => productsService.deleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function usePermanentlyDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => productsService.permanentlyDeleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useBulkEditProducts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: BulkEditProductsInput) =>
      productsService.bulkEditProducts(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
      refreshCatalogEditViews(queryClient);
    },
  });
}

export function useBulkDeleteProducts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (productIds: string[]) =>
      productsService.bulkDeleteProducts(productIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

/**
 * "Price still correct" for 1–200 products. Refreshes the lists and details
 * (their `priceCheckedAt` moved) and the dashboard's stale-price count.
 */
export function useConfirmProductPrices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => productsService.confirmPrices(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      queryClient.invalidateQueries({ queryKey: PRICE_AGE_QUERY_KEY });
    },
  });
}

export function useBulkPermanentlyDeleteProducts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (productIds: string[]) =>
      productsService.bulkPermanentlyDeleteProducts(productIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useBulkCreateProducts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      idempotencyKey: string;
      uploadedImages: Record<string, UploadedImageMeta>;
      products: CreateProductDto[];
    }) => productsService.bulkCreateProducts(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useBulkUploadImages() {
  return useMutation({
    mutationFn: (files: { file: File; key: string }[]) =>
      productsService.bulkUploadImages(files),
  });
}

export function useUploadProductImages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      files,
      onProgress,
    }: {
      productId: string;
      files: File[];
      onProgress?: (completed: number, total: number) => void;
    }) => productsService.uploadProductImages(productId, files, onProgress),
    // Invalidate on settle (not just success): uploads run one request per image,
    // so a mid-batch failure can still leave earlier images persisted — refetch
    // so the gallery reflects whatever actually made it to the backend.
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.productId),
      });
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useDeleteProductImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      imageId,
    }: {
      productId: string;
      imageId: string;
    }) => productsService.deleteProductImage(productId, imageId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.productId),
      });
    },
  });
}

export function useSetProductPrimaryImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      imageId,
    }: {
      productId: string;
      imageId: string;
    }) => productsService.setProductPrimaryImage(productId, imageId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.productId),
      });
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

export function useReorderProductImages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      order,
    }: {
      productId: string;
      order: { imageId: string; sortOrder: number }[];
    }) => productsService.reorderProductImages(productId, order),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.productId),
      });
    },
  });
}

// ── Search / cache maintenance (require search:admin) ───────────────────

export function useReindexProduct() {
  return useMutation({
    mutationFn: (productId: string) =>
      productsService.reindexProduct(productId),
    onSuccess: () => toast.success("Re-index queued for this product"),
    onError: (error) =>
      toast.error(getErrorMessage(error, "Failed to queue re-index")),
  });
}

export function useSyncCatalog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => productsService.syncCatalog(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists() });
      toast.success(
        "Search rebuild started for products and parts. It runs in the background.",
      );
    },
    onError: (error) =>
      toast.error(getErrorMessage(error, "Failed to start catalog re-sync")),
  });
}

export function useClearProductCache() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => productsService.clearProductCache(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      toast.success("Product cache cleared");
    },
    onError: (error) =>
      toast.error(getErrorMessage(error, "Failed to clear product cache")),
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CategoryInput) => productsService.createCategory(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.categories });
      void refreshStorefront("categories");
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      data,
    }: {
      categoryId: string;
      data: Partial<CategoryInput>;
    }) => productsService.updateCategory(categoryId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.categories });
      void refreshStorefront("categories");
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (categoryId: string) =>
      productsService.deleteCategory(categoryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.categories });
      void refreshStorefront("categories");
    },
  });
}

export function useMoveCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      newParentId,
    }: {
      categoryId: string;
      newParentId: string;
    }) => productsService.moveCategory(categoryId, newParentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.categories });
      void refreshStorefront("categories");
    },
  });
}

export function useCreateSubcategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      data,
    }: {
      categoryId: string;
      data: CategoryInput;
    }) => productsService.createSubcategory(categoryId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...productKeys.subcategories, variables.categoryId],
      });
      void refreshStorefront("categories");
    },
  });
}

export function useUpdateSubcategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      subId,
      data,
    }: {
      categoryId: string;
      subId: string;
      data: Partial<CategoryInput>;
    }) => productsService.updateSubcategory(categoryId, subId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...productKeys.subcategories, variables.categoryId],
      });
      void refreshStorefront("categories");
    },
  });
}

export function useDeleteSubcategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      subId,
    }: {
      categoryId: string;
      subId: string;
    }) => productsService.deleteSubcategory(categoryId, subId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...productKeys.subcategories, variables.categoryId],
      });
      void refreshStorefront("categories");
    },
  });
}

export function useReorderSubcategories() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      order,
    }: {
      categoryId: string;
      order: { subId: string; sortOrder: number }[];
    }) => productsService.reorderSubcategories(categoryId, order),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...productKeys.subcategories, variables.categoryId],
      });
      void refreshStorefront("categories");
    },
  });
}

export function useCreateBrand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: BrandInput) => productsService.createBrand(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.brands });
    },
  });
}

export function useUpdateBrand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      brandId,
      data,
    }: {
      brandId: string;
      data: Partial<BrandInput>;
    }) => productsService.updateBrand(brandId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.brands });
    },
  });
}

export function useDeleteBrand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (brandId: string) => productsService.deleteBrand(brandId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.brands });
    },
  });
}

// ── Category banners ───────────────────────────────────────────────────

export function useUploadCategoryBanners() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      files,
      onProgress,
      meta,
    }: {
      categoryId: string;
      files: File[];
      onProgress?: (completed: number, total: number) => void;
      meta?: ProductImageMeta[];
    }) =>
      productsService.uploadCategoryBanners(
        categoryId,
        files,
        onProgress,
        meta,
      ),
    // Invalidate on settle, not just success: the upload runs one request per
    // banner, so a failure partway through still leaves earlier files stored.
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.categoryDetail(variables.categoryId),
      });
    },
  });
}

export function useDeleteCategoryBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      bannerId,
    }: {
      categoryId: string;
      bannerId: string;
    }) => productsService.deleteCategoryBanner(categoryId, bannerId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.categoryDetail(variables.categoryId),
      });
    },
  });
}

export function useSetPrimaryCategoryBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      bannerId,
    }: {
      categoryId: string;
      bannerId: string;
    }) => productsService.setPrimaryCategoryBanner(categoryId, bannerId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: productKeys.categoryDetail(variables.categoryId),
      });
    },
  });
}

/**
 * Product details for the bulk price page, fetched a few at a time (the
 * backend's per-IP cap). Settled results: one failed load does not hide the rest.
 */
export function useBulkPriceProducts(ids: string[]) {
  return useQuery({
    queryKey: [...productKeys.all, "bulk-price", ids] as const,
    queryFn: () =>
      runLimited(ids, BULK_PRICE_CONCURRENCY, (id) => productsService.getProduct(id)),
    enabled: ids.length > 0,
    refetchOnWindowFocus: false,
  });
}

/** One variant's new base price, from the bulk price page. */
export function useSaveProductVariantPrice() {
  const queryClient = useQueryClient();
  return {
    save: (productId: string, variantId: string, price: number) =>
      productsService.updateVariant(productId, variantId, { price }),
    /** Refresh lists and details, but not the bulk page's own query. */
    refresh: () => {
      queryClient.invalidateQueries({
        queryKey: productKeys.all,
        predicate: (q) => q.queryKey[1] !== "bulk-price",
      });
      refreshCatalogEditViews(queryClient);
    },
  };
}
