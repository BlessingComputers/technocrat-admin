import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { REWARDS_QUERY_KEY } from "@/lib/utils/catalog-edit-refresh";

import { staffHistory } from "../model/reward-rules";
import { rewardsService } from "./rewards.service";
import type {
  AdjustmentInput,
  PaidInput,
  RewardRateInput,
} from "../types/rewards";

export const rewardKeys = {
  all: REWARDS_QUERY_KEY,
  me: () => [...rewardKeys.all, "me"] as const,
  months: () => [...rewardKeys.all, "months"] as const,
  month: (month?: string) =>
    [...rewardKeys.all, "month", month ?? "open"] as const,
  rate: () => [...rewardKeys.all, "rate"] as const,
  staff: (staffId: string) => [...rewardKeys.all, "staff", staffId] as const,
};

export function useMyRewards() {
  return useQuery({
    queryKey: rewardKeys.me(),
    queryFn: () => rewardsService.getMine(),
  });
}

export function useRewardMonths(enabled: boolean) {
  return useQuery({
    queryKey: rewardKeys.months(),
    queryFn: () => rewardsService.getMonths(),
    enabled,
  });
}

export function useRewardMonth(month: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: rewardKeys.month(month),
    queryFn: () => rewardsService.getMonth(month),
    enabled,
    // Keep the last month on screen while the picked one loads.
    placeholderData: keepPreviousData,
  });
}

/**
 * Every month for one uploader, newest first, in one call (Technocrat ask 23, Blessing ask 55, #311).
 * Before that route, this loaded every month and kept the uploader's row.
 *
 * `staff` comes from the open month, which the backend always returns, so the
 * page can name an uploader who has no counted month yet. Under
 * `rewardKeys.all`, so an adjust or mark-paid refreshes it.
 */
export function useStaffRewardHistory(staffId: string, enabled: boolean) {
  const query = useQuery({
    queryKey: rewardKeys.staff(staffId),
    queryFn: () => rewardsService.getStaff(staffId),
    enabled: enabled && !!staffId,
  });
  return {
    rows: query.data ? staffHistory(query.data) : [],
    staff: query.data?.openMonth.staff,
    error: query.error,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}

export function useRewardRate(enabled: boolean) {
  return useQuery({
    queryKey: rewardKeys.rate(),
    queryFn: () => rewardsService.getRate(),
    enabled,
  });
}

/** Every write can move the open month, the month table and "My rewards". */
function useInvalidateRewards() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: rewardKeys.all });
}

export function useUpdateRewardRate() {
  const invalidate = useInvalidateRewards();
  return useMutation({
    mutationFn: (input: RewardRateInput) => rewardsService.updateRate(input),
    onSuccess: invalidate,
  });
}

export function useAdjustReward() {
  const invalidate = useInvalidateRewards();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdjustmentInput }) =>
      rewardsService.adjust(id, input),
    // A 409 means someone else changed the row, so refresh on error too.
    onSettled: invalidate,
  });
}

export function useMarkRewardPaid() {
  const invalidate = useInvalidateRewards();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PaidInput }) =>
      rewardsService.markPaid(id, input),
    onSettled: invalidate,
  });
}
