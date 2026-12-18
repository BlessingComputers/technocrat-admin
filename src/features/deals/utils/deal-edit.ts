// Editing an ACTIVE deal (backend ask 62, #357).
//
// The backend diffs the new `targets` against the deal's LIVE rules by exact
// scope and writes rule by rule, with no rollback. These helpers let the form
// say what a save will do before it moves prices, and say what it did after.

import { ApiError } from "@/lib/api/error";
import { getErrorMessage } from "@/lib/api/error-message";

import {
  dealTargetScopeKey,
  targetHasScope,
  type DealDetail,
  type DealEditOutcome,
  type DealTarget,
} from "../types/deals";

export interface DealEditPlan {
  added: number;
  removed: number;
  updated: number;
  unchanged: number;
}

/**
 * What saving `next` over a running deal will do, counted the way the backend
 * decides it: by scope against the deal's live rules.
 *
 * A target that failed when the deal started has no live rule, so keeping it
 * in the list counts as "added" (the backend retries it). A live rule that no
 * target lists counts as "removed". Without `rules` on the detail (an older
 * server), the saved targets stand in for the live rules.
 */
export function planDealEdit(deal: DealDetail, next: DealTarget[]): DealEditPlan {
  const live = liveRuleMap(deal);
  const nextKeys = new Set(next.map(dealTargetScopeKey));

  const plan: DealEditPlan = { added: 0, removed: 0, updated: 0, unchanged: 0 };
  for (const t of next) {
    const pct = live.get(dealTargetScopeKey(t));
    if (pct === undefined) plan.added++;
    else if (pct === t.markupPercentage) plan.unchanged++;
    else plan.updated++;
  }
  // Removed: listed before or live now, and not listed any more. A target
  // that never started is removed too, though it has no rule to cancel.
  const gone = new Set<string>();
  for (const t of deal.targets) {
    const key = dealTargetScopeKey(t);
    if (!nextKeys.has(key)) gone.add(key);
  }
  for (const key of live.keys()) {
    if (!nextKeys.has(key)) gone.add(key);
  }
  plan.removed = gone.size;
  return plan;
}

function liveRuleMap(deal: DealDetail): Map<string, number> {
  const map = new Map<string, number>();
  const rules = deal.rules;
  if (!rules || (!rules.products && !rules.parts)) {
    for (const t of deal.targets) map.set(dealTargetScopeKey(t), t.markupPercentage);
    return map;
  }
  for (const r of rules.products ?? []) {
    if (!r.isActive) continue;
    map.set(
      dealTargetScopeKey({
        entityType: "product",
        productId: r.productId ?? undefined,
        categoryId: r.categoryId ?? undefined,
        brandId: r.brandId ?? undefined,
        markupPercentage: 0,
      }),
      Number(r.markupPercentage),
    );
  }
  for (const r of rules.parts ?? []) {
    if (!r.isActive) continue;
    map.set(
      dealTargetScopeKey({
        entityType: "part",
        partId: r.partId ?? undefined,
        categoryId: r.categoryId ?? undefined,
        brandId: r.brandId ?? undefined,
        partTypeId: r.partTypeId ?? undefined,
        markupPercentage: 0,
      }),
      Number(r.markupPercentage),
    );
  }
  return map;
}

/** True when the plan changes no price: only the name, notes or terms moved. */
export function planMovesNoPrice(plan: DealEditPlan): boolean {
  return plan.added === 0 && plan.removed === 0 && plan.updated === 0;
}

/** "2 added, 1 removed, 3 new %", or "" when no target changes. */
export function describeDealEditPlan(plan: DealEditPlan): string {
  const parts: string[] = [];
  if (plan.added) parts.push(`${plan.added} added`);
  if (plan.removed) parts.push(`${plan.removed} removed`);
  if (plan.updated) parts.push(`${plan.updated} with a new discount`);
  return parts.join(", ");
}

/**
 * Every repeated target, as its index → the index of the first target with
 * the same exact scope, in list order. The backend refuses a list with a
 * repeat with a 400 that points at no row, so the form catches them first,
 * all at once: a 100-row deal must not need one save per repeat.
 *
 * A row that names no scope yet is skipped: two fresh empty rows are not a
 * repeat, and the form's own validation catches them.
 */
export function duplicateTargetMap(targets: DealTarget[]): Map<number, number> {
  const firstByKey = new Map<string, number>();
  const repeats = new Map<number, number>();
  targets.forEach((t, i) => {
    if (!targetHasScope(t)) return;
    const key = dealTargetScopeKey(t);
    const first = firstByKey.get(key);
    if (first === undefined) firstByKey.set(key, i);
    else repeats.set(i, first);
  });
  return repeats;
}

/**
 * The form error for a list with repeats: names each repeated row, the row
 * it repeats and, for one repeat, the item, so staff need not save again to
 * find the next one.
 */
export function describeDuplicateTargets(
  repeats: Map<number, number>,
  targets: DealTarget[],
): string {
  if (repeats.size === 1) {
    const [i, first] = [...repeats][0];
    const name = targets[i]?.notes?.trim();
    const what = name ? `“${name}”` : "the same category and brand";
    return `Targets ${first + 1} and ${i + 1} both put ${what} on sale. A deal can list each item only once. Remove one of the two.`;
  }
  const pairs = [...repeats].map(([i, first]) => `${i + 1} repeats ${first + 1}`);
  const shown = pairs.slice(0, 8).join(", ");
  const more = pairs.length > 8 ? `, and ${pairs.length - 8} more` : "";
  return `${repeats.size} targets repeat an earlier one (${shown}${more}). A deal can list each item only once. Remove the repeats; the first of each stays.`;
}

function errorCode(err: unknown): string | undefined {
  if (!(err instanceof ApiError)) return undefined;
  const code = (err.data as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * A plain message for a failed deal edit, start or end.
 *
 * `DEAL_BUSY` is not a failure: another edit, start or end of this deal is
 * running, or the five-minute expiry sweep has it. The rest keep the
 * backend's own sentence, which names the deal.
 */
export function dealErrorMessage(err: unknown, fallback: string): string {
  switch (errorCode(err)) {
    case "DEAL_BUSY":
      return "Someone else is changing this deal, or the five-minute sweep is running. Nothing was saved. Try again in a moment.";
    case "DEAL_IS_HUNT_DROP":
      return "This deal is a treasure-hunt drop. Change it from its hunt campaign.";
    case "DEAL_ALREADY_STARTED":
      return "This deal has already started, so its start time can't change. Reload the page and try again.";
    case "DEAL_NOT_DELETABLE":
      return "This deal is running or has ended, so it can't be deleted. To stop a running deal, end it.";
    case "DEAL_NOT_EDITABLE":
      return "This deal has ended, so it can't be edited. Press Run again on the deal to copy it into a new draft.";
    default:
      return getErrorMessage(err, fallback);
  }
}

/** True for the 409 that means "try again in a moment", not "this failed". */
export function isDealBusy(err: unknown): boolean {
  return errorCode(err) === "DEAL_BUSY";
}

/** The toast after an edit of a running deal. */
export function describeDealEditOutcome(outcome: DealEditOutcome): string {
  const ok = (action: string) =>
    outcome.results.filter((r) => r.action === action && r.success).length;
  const done = describeDealEditPlan({
    added: ok("added"),
    removed: ok("removed"),
    updated: ok("updated"),
    unchanged: 0,
  });
  if (outcome.targetsFailed > 0) {
    return `Saved, but ${outcome.targetsFailed} change${outcome.targetsFailed === 1 ? "" : "s"} did not apply. See the deal for which.`;
  }
  if (outcome.ruleTermsError) {
    return "Saved, but the new end time or coupon rule did not reach the live prices. Save again to repair it.";
  }
  return done ? `Deal updated: ${done}. Prices changed now.` : "Deal updated. No price changed.";
}

/**
 * Where "Run again" goes for a deal: the create form, filled from this one.
 * An ENDED deal is terminal on the backend, so running it again is a new deal.
 */
export function runAgainHref(dealId: string): string {
  return `/pricing/deals/new?from=${encodeURIComponent(dealId)}`;
}
