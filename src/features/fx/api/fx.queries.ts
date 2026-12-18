import { useEffect, useRef } from "react";
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { PRICE_AGE_QUERY_KEY } from "@/lib/utils/price-age";
import { fxService } from "./fx.service";
import type { FxLinkInput, FxScope, FxSettingsInput, FxStatus } from "../types/fx";
import { isBusyStatus } from "../utils/fx-controls";

export const fxKeys = {
  all: ["fx"] as const,
  status: () => [...fxKeys.all, "status"] as const,
  coverage: () => [...fxKeys.all, "coverage"] as const,
  history: (page: number) => [...fxKeys.all, "history", page] as const,
  standingLinks: () => [...fxKeys.all, "standing-links"] as const,
};

/**
 * List caches a link change makes stale. Written as key roots, not imported:
 * features may not import each other (ARCHITECTURE.md rule 2). They match
 * `productKeys.lists()` and `partKeys.lists()`.
 */
const LINKED_LIST_KEYS = [
  ["products", "list"],
  ["parts", "list"],
] as const;

export function useFxCoverage() {
  return useQuery({
    queryKey: fxKeys.coverage(),
    queryFn: () => fxService.getCoverage(),
    staleTime: 60_000,
  });
}

/** How often the page asks again while a run is queued or applying. */
const BUSY_POLL_MS = 3_000;

export function useFxHistory(page: number) {
  return useQuery({
    queryKey: fxKeys.history(page),
    queryFn: () => fxService.getHistory(page),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.data.some((log) => isBusyStatus(log.status)) ? BUSY_POLL_MS : false,
  });
}

export function useFxStatus() {
  return useQuery({
    queryKey: fxKeys.status(),
    queryFn: () => fxService.getStatus(),
  });
}

/**
 * True while the newest history page has a queued or applying run. When a
 * run ends, refreshes the rate card and every price list, because prices may
 * have moved.
 */
export function useFxRunWatcher(): boolean {
  const queryClient = useQueryClient();
  const { data } = useFxHistory(1);
  const busy = !!data?.data.some((log) => isBusyStatus(log.status));
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      queryClient.invalidateQueries({ queryKey: fxKeys.status() });
      queryClient.invalidateQueries({ queryKey: PRICE_AGE_QUERY_KEY });
      for (const key of LINKED_LIST_KEYS) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    }
    wasBusy.current = busy;
  }, [busy, queryClient]);
  return busy;
}

/**
 * Check, apply, rollback and approve answer 202 before the worker starts, so
 * the new history row can come a few seconds later. Ask now and twice more;
 * once a busy row shows, `useFxHistory` polls by itself.
 */
const FOLLOW_UP_MS = [2_500, 8_000] as const;

function refreshFx(queryClient: QueryClient, followUp = false) {
  const run = () => {
    queryClient.invalidateQueries({ queryKey: fxKeys.status() });
    queryClient.invalidateQueries({ queryKey: [...fxKeys.all, "history"] });
  };
  run();
  if (followUp) for (const ms of FOLLOW_UP_MS) setTimeout(run, ms);
}

/** POST, so a mutation: nothing is cached, and each click asks again. */
export function useFxPreview() {
  return useMutation({
    mutationFn: (officialRate: number) => fxService.preview(officialRate),
  });
}

export function useUpdateFxSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FxSettingsInput) => fxService.updateSettings(input),
    onSuccess: (settings) => {
      queryClient.setQueryData<FxStatus>(fxKeys.status(), (old) => (old ? { ...old, settings } : old));
      refreshFx(queryClient);
    },
  });
}

export function useFxCheckNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fxService.checkNow(),
    onSuccess: () => refreshFx(queryClient, true),
  });
}

export function useFxApplyRate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (officialRate: number) => fxService.applyRate(officialRate),
    onSuccess: () => refreshFx(queryClient, true),
  });
}

export function useFxRollback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fxService.rollback(),
    onSuccess: () => refreshFx(queryClient, true),
  });
}

/**
 * Asks the rate sources now. Changes no price, but the fetched rates are
 * saved, so the rate card's "Last check" moves.
 */
export function useFxLiveRate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fxService.liveRate(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: fxKeys.status() }),
  });
}

/** A dry run for an emergency rate. POST, so a mutation: each click asks again. */
export function useFxPreviewScoped() {
  return useMutation({
    mutationFn: ({ officialRate, scope }: { officialRate: number; scope: FxScope }) =>
      fxService.previewScoped(officialRate, scope),
  });
}

/** Queues an emergency rate for a selection. The history shows the run. */
export function useFxApplyScoped() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ officialRate, scope }: { officialRate: number; scope: FxScope }) =>
      fxService.applyScoped(officialRate, scope),
    onSuccess: () => refreshFx(queryClient, true),
  });
}

/**
 * Type-ahead over the linked items of one catalogue, for the emergency
 * selection. Unlinked items are skipped by the backend, so they are not
 * offered. Off below two characters; the picker debounces the term.
 */
export function useFxLinkedSearch(kind: "product" | "part", term: string) {
  const q = term.trim();
  return useQuery({
    queryKey: [...fxKeys.all, "linked-search", kind, q],
    queryFn: () => fxService.searchLinked(kind, q),
    enabled: q.length >= 2,
    staleTime: 30_000,
  });
}

export function useFxDecideLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ logId, approve }: { logId: string; approve: boolean }) =>
      approve ? fxService.approve(logId) : fxService.reject(logId),
    // Refresh on an error too: a 400 means someone else decided first.
    onSettled: (_data, _error, { approve }) => refreshFx(queryClient, approve),
  });
}

export function useFxStandingLinks() {
  return useQuery({
    queryKey: fxKeys.standingLinks(),
    queryFn: () => fxService.getStandingLinks(),
  });
}

// Taxonomy rarely changes within a session.
const TAXONOMY_STALE_MS = 5 * 60_000;

export function useFxCategories() {
  return useQuery({
    queryKey: [...fxKeys.all, "categories"],
    queryFn: () => fxService.getCategories(),
    staleTime: TAXONOMY_STALE_MS,
  });
}

export function useFxBrands() {
  return useQuery({
    queryKey: [...fxKeys.all, "brands"],
    queryFn: () => fxService.getBrands(),
    staleTime: TAXONOMY_STALE_MS,
  });
}

export function useSetFxLinked() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FxLinkInput) => fxService.setLinked(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: fxKeys.coverage() });
      queryClient.invalidateQueries({ queryKey: fxKeys.standingLinks() });
      // The price-age card leaves linked items out, so its count moves too.
      queryClient.invalidateQueries({ queryKey: PRICE_AGE_QUERY_KEY });
      for (const key of LINKED_LIST_KEYS) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useDeleteFxStandingLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fxService.deleteStandingLink(id),
    // Nothing is unlinked, so only the standing-link list changes.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: fxKeys.standingLinks() }),
  });
}
