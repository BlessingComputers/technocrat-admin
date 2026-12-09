import {
  skipToken,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { dealsService, type DealsListParams } from "./deals.service";
import type {
  CreateDealInput,
  Deal,
  DealEditOutcome,
  DealStartResponse,
  DealTarget,
  UpdateDealInput,
} from "../types/deals";
import {
  previewRequests,
  summarisePriceCheck,
  type PreviewRequest,
  type PreviewResponse,
} from "../utils/deal-price-check";

// ── Query keys ─────────────────────────────────────────────────────────

export const dealKeys = {
  all: ["deals"] as const,
  lists: () => [...dealKeys.all, "list"] as const,
  /** One page of one list variant. A missing `status` is every status. */
  list: ({ status, page = 1, limit = 20 }: DealsListParams = {}) =>
    [...dealKeys.lists(), status ?? "all", page, limit] as const,
  /** Ended deals, 20 a page, for "Show ended". Under `lists()` so starts and ends refresh it. */
  ended: () => [...dealKeys.lists(), "ENDED", "infinite"] as const,
  detail: (id: string) => [...dealKeys.all, "detail", id] as const,
  /**
   * Where the per-target outcome of a start is parked.
   *
   * `results` exists only in the start response — refetching the deal loses it
   * — so the mutation writes it here and the detail page reads it back. Not a
   * query anyone fetches: nothing has a `queryFn`, it is written and read.
   */
  startResult: (id: string) => [...dealKeys.all, "start-result", id] as const,
  /**
   * Where the per-target outcome of an edit of a running deal is parked, for
   * the same reason as `startResult`: `results` exists only in the PATCH
   * response. Written and read, never fetched.
   */
  editResult: (id: string) => [...dealKeys.all, "edit-result", id] as const,
  itemSearch: (entity: "product" | "part", term: string) =>
    [...dealKeys.all, "item-search", entity, term] as const,
  clashRules: (entity: "product" | "part") =>
    [...dealKeys.all, "clash-rules", entity] as const,
  taxonomy: (kind: "categories" | "brands" | "part-types") =>
    [...dealKeys.all, "taxonomy", kind] as const,
};

/**
 * The other two slices' cache prefixes, as raw strings.
 *
 * Starting or ending a deal rewrites markup-rule rows and moves prices, so both
 * Markup lists go stale. Their key factories live in `features/products` and
 * `features/parts`, which this feature may not import (`boundaries/
 * dependencies`) — so the prefixes are written out here, matching
 * `markupRuleKeys.all` and `partPricingKeys.rules` exactly. If either is
 * renamed, this goes with it; there is no type to catch the drift.
 */
const MARKUP_RULES_PREFIX = ["markup-rules"] as const;
const PART_MARKUP_RULES_PREFIX = ["part-markup-rules"] as const;

// ── Queries ────────────────────────────────────────────────────────────

/**
 * One page of deals, optionally one status of them. Both the page and the
 * status filter are the server's.
 *
 * `keepPreviousData` holds the current page on screen while the next one loads,
 * so paging and switching chips do not flash the skeleton.
 */
export function useDeals(params: DealsListParams = {}) {
  return useQuery({
    queryKey: dealKeys.list(params),
    queryFn: () => dealsService.getDeals(params),
    placeholderData: keepPreviousData,
  });
}

/**
 * Ended deals for the folded group, 20 at a time. The first page always loads:
 * its `meta.total` is the count on "Show ended (N)".
 */
export function useEndedDeals() {
  return useInfiniteQuery({
    queryKey: dealKeys.ended(),
    queryFn: ({ pageParam }) =>
      dealsService.getDeals({ status: "ENDED", page: pageParam, limit: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined,
  });
}

export function useDeal(id?: string) {
  return useQuery({
    queryKey: dealKeys.detail(id ?? ""),
    queryFn: () => dealsService.getDeal(id!),
    enabled: !!id,
  });
}

/**
 * What customers would pay once this deal starts, for a DRAFT or SCHEDULED
 * deal. Keyed under the deal's detail key, so saving an edit refetches it.
 * Calls go four at a time: a deal of many percentages is many calls, and the
 * backend caps each IP at 25 in flight.
 */
export function useDealPriceCheck(deal: Deal | undefined) {
  const enabled = deal?.status === "DRAFT" || deal?.status === "SCHEDULED";
  return useQuery({
    queryKey: [...dealKeys.detail(deal?.id ?? ""), "price-check", deal?.targets] as const,
    queryFn: async () => {
      const requests = previewRequests(deal!.targets);
      const responses: PreviewResponse[] = [];
      for (let i = 0; i < requests.length; i += 4) {
        responses.push(...(await Promise.all(requests.slice(i, i + 4).map(runPreview))));
      }
      return summarisePriceCheck(responses);
    },
    enabled,
    // A 403 (no markup read permission) will not pass on a retry.
    retry: false,
    refetchOnWindowFocus: false,
  });
}

async function runPreview(req: PreviewRequest): Promise<PreviewResponse> {
  return req.entity === "product"
    ? { entity: "product", itemScoped: req.itemScoped, rows: await dealsService.previewProducts(req.input) }
    : { entity: "part", itemScoped: req.itemScoped, rows: await dealsService.previewParts(req.input) };
}

/**
 * The per-target outcome of the last start, if it happened in this session.
 *
 * Cache-only: `skipToken`, so this never fetches and never errors. After a
 * reload it is empty and the detail page falls back to the rule-count
 * shortfall, which is durable.
 */
export function useDealStartResult(id?: string) {
  return useQuery<DealStartResponse | undefined>({
    queryKey: dealKeys.startResult(id ?? ""),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  }).data;
}

/**
 * The per-target outcome of the last edit of this running deal, if it happened
 * in this session. Cache-only, like `useDealStartResult`.
 */
export function useDealEditResult(id?: string) {
  return useQuery<DealEditOutcome | undefined>({
    queryKey: dealKeys.editResult(id ?? ""),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  }).data;
}

/**
 * Markup rules on one catalogue, unfiltered, for the target builder's clash
 * check. Kept warm for a minute: a twelve-row form asks the same question
 * twelve times.
 */
export function useClashRules(entity: "product" | "part", enabled = true) {
  return useQuery({
    queryKey: dealKeys.clashRules(entity),
    queryFn: () =>
      entity === "product"
        ? dealsService.getProductMarkupRules()
        : dealsService.getPartMarkupRules(),
    enabled,
    staleTime: 60_000,
  });
}

export function useDealCategories() {
  return useQuery({
    queryKey: dealKeys.taxonomy("categories"),
    queryFn: () => dealsService.getCategories(),
    staleTime: 5 * 60_000,
  });
}

export function useDealBrands() {
  return useQuery({
    queryKey: dealKeys.taxonomy("brands"),
    queryFn: () => dealsService.getBrands(),
    staleTime: 5 * 60_000,
  });
}

export function useDealPartTypes() {
  return useQuery({
    queryKey: dealKeys.taxonomy("part-types"),
    queryFn: () => dealsService.getPartTypes(),
    staleTime: 5 * 60_000,
  });
}

/**
 * Type-ahead over one catalogue for an exact-item target. Disabled below two
 * characters so an empty picker never pulls the whole catalogue; the picker
 * debounces the term before it gets here.
 */
export function useDealItemSearch(entity: "product" | "part", term: string) {
  const query = term.trim();
  return useQuery({
    queryKey: dealKeys.itemSearch(entity, query),
    queryFn: () =>
      entity === "product"
        ? dealsService.searchProducts(query)
        : dealsService.searchParts(query),
    enabled: query.length >= 2,
    staleTime: 30_000,
  });
}

// ── Mutations ──────────────────────────────────────────────────────────

/**
 * Create a deal. Writes no rules and moves no prices, so only the deal lists
 * need refreshing — the Markup screens are untouched until it starts.
 */
export function useCreateDeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateDealInput) => dealsService.createDeal(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dealKeys.lists() });
    },
  });
}

/**
 * Edit a deal.
 *
 * DRAFT or SCHEDULED: no rule exists yet, so no price moves and only the
 * lists and this deal refresh.
 *
 * ACTIVE: the response carries `results`. They are parked under
 * `dealKeys.editResult(id)` with the targets as they were before the edit (a
 * removed result's `index` points into that list), and any start result is
 * dropped, because its indexes point into the old list. Prices moved, so both
 * Markup lists and the clash rules refresh, as on start and end.
 *
 * The deal refetches on an error too: a 409 means it moved on without us.
 */
export function useUpdateDeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateDealInput;
      /** The targets before this edit. Needed only for a running deal. */
      previousTargets?: DealTarget[];
    }) => dealsService.updateDeal(id, data),
    onSuccess: (res, { id, previousTargets }) => {
      if (res.results) {
        queryClient.setQueryData<DealEditOutcome>(dealKeys.editResult(id), {
          results: res.results,
          targetsFailed: res.targetsFailed ?? res.results.filter((r) => !r.success).length,
          ruleTermsError: res.ruleTermsError,
          previousTargets: previousTargets ?? [],
        });
        queryClient.removeQueries({ queryKey: dealKeys.startResult(id) });
        queryClient.invalidateQueries({ queryKey: MARKUP_RULES_PREFIX });
        queryClient.invalidateQueries({ queryKey: PART_MARKUP_RULES_PREFIX });
        queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("product") });
        queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("part") });
      }
      queryClient.invalidateQueries({ queryKey: dealKeys.lists() });
      queryClient.invalidateQueries({ queryKey: dealKeys.detail(id) });
    },
    onError: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: dealKeys.detail(id) });
    },
  });
}

/** Delete a DRAFT or SCHEDULED deal. Drops its detail from the cache. */
export function useDeleteDeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dealsService.deleteDeal(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: dealKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: dealKeys.lists() });
    },
  });
}

/**
 * Start a deal.
 *
 * Two things happen on success beyond the refetch. The `results` array is
 * parked under `dealKeys.startResult(id)`, because it exists in this one
 * response and the detail page is where it gets read. And both Markup lists are
 * invalidated: starting a deal writes markup-rule rows and moves prices, so the
 * screens next door are now stale.
 *
 * A 200 does not mean every target took — read `targetsFailed`.
 */
export function useStartDeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dealsService.startDeal(id),
    onSuccess: (data, id) => {
      queryClient.setQueryData(dealKeys.startResult(id), data);
      queryClient.invalidateQueries({ queryKey: dealKeys.lists() });
      queryClient.invalidateQueries({ queryKey: dealKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: MARKUP_RULES_PREFIX });
      queryClient.invalidateQueries({ queryKey: PART_MARKUP_RULES_PREFIX });
      queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("product") });
      queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("part") });
    },
  });
}

/**
 * End a deal: every rule it started resets to base and the deal is terminal.
 * Same invalidation set as start, for the same reason — prices moved.
 */
export function useEndDeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dealsService.endDeal(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: dealKeys.lists() });
      queryClient.invalidateQueries({ queryKey: dealKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: MARKUP_RULES_PREFIX });
      queryClient.invalidateQueries({ queryKey: PART_MARKUP_RULES_PREFIX });
      queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("product") });
      queryClient.invalidateQueries({ queryKey: dealKeys.clashRules("part") });
    },
  });
}
