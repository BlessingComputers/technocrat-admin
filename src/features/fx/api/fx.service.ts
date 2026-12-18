import { api } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  FxCategoryNode,
  FxLog,
  FxPreview,
  FxSettings,
  FxSettingsInput,
  FxStatus,
  FxTaxonomyOption,
  FxCoverage,
  FxHistoryPage,
  FxLinkInput,
  FxLinkResult,
  FxStandingLink,
} from "../types/fx";

const { fx, products } = API_ENDPOINTS;

interface TotalOnly {
  meta?: { total?: number };
}

/**
 * Count rows through a list endpoint: ask for one row and read `meta.total`.
 * Only `/products/all` and `/products/parts` honour `fxLinked` (see
 * `lib/utils/fx-link.ts`), so these are the only two lists used here.
 */
async function countProducts(fxLinked?: "true"): Promise<number> {
  // `/products/all` keeps `meta` beside `data`, so the envelope needs `raw`.
  const res = await api.get<TotalOnly>(products.list, {
    params: { page: 1, limit: 1, fxLinked },
    raw: true,
  });
  return res.meta?.total ?? 0;
}

async function countParts(fxLinked?: "true"): Promise<number> {
  // The parts list nests `meta` with the array, so the plain unwrap keeps it.
  // Staff see inactive parts unless asked, and the products list is active
  // only by default, so ask for active parts to compare like with like.
  const res = await api.get<TotalOnly>(products.parts.list, {
    params: { page: 1, limit: 1, isActive: "true", fxLinked },
  });
  return res.meta?.total ?? 0;
}

export const fxService = {
  /** Settings, applied rate, newest fetched rates, waiting run. `products:read`. */
  getStatus: () => api.get<FxStatus>(fx.status),

  /** What an official rate would do. Writes nothing. `products:read`. */
  preview: (officialRate: number) => api.post<FxPreview>(fx.preview, { officialRate }),

  /** SUPER_ADMIN. Send only the fields that change. */
  updateSettings: (input: FxSettingsInput) => api.patch<FxSettings>(fx.settings, input),

  /** SUPER_ADMIN. Queues a rate check (202). The result shows in the history. */
  checkNow: () => api.post<{ queued: true }>(fx.check),

  /** SUPER_ADMIN. Sets the official rate by hand; the gap is added. Queued (202). */
  applyRate: (officialRate: number) => api.post<FxLog>(fx.apply, { officialRate }),

  /** SUPER_ADMIN. Back to the rate before the last applied change. Queued (202). */
  rollback: () => api.post<FxLog>(fx.rollback),

  /**
   * SUPER_ADMIN. A run waiting for approval goes ahead. Queued (202). A 400
   * (the run no longer waits) is expected when another tab decided first;
   * the buttons show it as a toast, so it is not logged.
   */
  approve: (logId: string) =>
    api.post<FxLog>(fx.approve(logId), undefined, { quietStatuses: [400] }),

  /** SUPER_ADMIN. A run waiting for approval is dropped. A 400 as for approve. */
  reject: (logId: string) =>
    api.post<FxLog>(fx.reject(logId), undefined, { quietStatuses: [400] }),

  /** Active products and parts, all vs linked. Four one-row list calls. */
  getCoverage: async (): Promise<FxCoverage> => {
    const [productsTotal, productsLinked, partsTotal, partsLinked] =
      await Promise.all([
        countProducts(),
        countProducts("true"),
        countParts(),
        countParts("true"),
      ]);
    return {
      products: { linked: productsLinked, total: productsTotal },
      parts: { linked: partsLinked, total: partsTotal },
    };
  },

  /** Every FX decision, newest first. `RECORDED` rows are dry runs. */
  getHistory: (page: number, limit = 20) =>
    api.get<FxHistoryPage>(fx.history, { params: { page, limit } }),

  getStandingLinks: () => api.get<FxStandingLink[]>(fx.standingLinks),

  /** SUPER_ADMIN. Links or unlinks a category/brand scope now. */
  setLinked: (input: FxLinkInput) => api.post<FxLinkResult>(fx.link, input),

  /** The category tree (roots with `children`), for the scope picker. */
  getCategories: () => api.get<FxCategoryNode[]>(products.categories),

  getBrands: () => api.get<FxTaxonomyOption[]>(products.brands),

  /** SUPER_ADMIN. New items in the scope start unlinked; nothing is unlinked. */
  deleteStandingLink: (id: string) =>
    api.delete<{ deleted: true }>(fx.standingLink(id)),
};
