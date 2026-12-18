"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";

import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SkeletonRows } from "@/components/shared/skeletons";
import { ApiError } from "@/lib/api/error";
import { usePermissions } from "@/lib/auth/use-permissions";

import {
  useDeal,
  useDeleteDeal,
  useDealBrands,
  useDealCategories,
  useDealEditResult,
  useDealPartTypes,
  useDealStartResult,
  useEndDeal,
  useStartDeal,
} from "../api/deals.queries";
import {
  failedTargetCount,
  liveRuleCounts,
  type Deal,
  type DealDetail,
  type DealEditOutcome,
  type DealEditResult,
  type DealStartResult,
  type DealTarget,
} from "../types/deals";
import {
  dealErrorMessage,
  describeDealEditPlan,
  runAgainHref,
} from "../utils/deal-edit";
import {
  dealExpiry,
  dealStart,
  formatDealDistance,
  formatDealTime,
} from "../utils/deal-timing";
import { entityLabel, targetScopeLabel } from "../utils/deal-scope";
import { DealPriceCheck } from "./deal-price-check";
import { DealRail } from "./deal-rail";
import { DealStatusBadge } from "./deal-status-badge";

/**
 * The right panel of `/pricing/deals?deal=<id>`: one deal, and the two buttons that move prices.
 *
 * This is where a deal is started, because starting is where partial failure
 * happens: the response carries one result per target, and a deal can come back
 * ACTIVE with three of twelve targets never materialised. The list has no room
 * for twelve rows of explanation, and the `results` array exists in that one
 * response and nowhere else — so it is caught here, parked in the query cache,
 * and rendered against the target table.
 */
export function DealDetailView({
  dealId,
  others,
  now,
}: {
  dealId: string;
  /** Running and coming-up deals, for the "runs at the same time" rails. */
  others: Deal[];
  now: number;
}) {
  const { can } = usePermissions();
  const canWrite = can("discounts:write") || can("priceMarkup:write");

  const { data: deal, isLoading, isError, error, refetch } = useDeal(dealId);
  const startResult = useDealStartResult(dealId);
  const editResult = useDealEditResult(dealId);
  const startDeal = useStartDeal();
  const endDeal = useEndDeal();
  const deleteDeal = useDeleteDeal();
  const router = useRouter();

  const { data: categories = [] } = useDealCategories();
  const { data: brands = [] } = useDealBrands();
  const { data: partTypes = [] } = useDealPartTypes();

  const [confirmStart, setConfirmStart] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (isLoading) {
    return (
      <Card className="p-5">
        <SkeletonRows rows={5} rowHeight="h-12" />
      </Card>
    );
  }

  if (isError || !deal) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <Card className="items-center justify-center gap-3 py-16 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <AppIcon icon="solar:sale-linear" className="size-7" />
        </div>
        <div>
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {notFound ? "That deal is gone" : "Couldn’t load this deal"}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {notFound
              ? "It may have been created against a different environment."
              : "Reading a deal needs the discounts:read permission."}
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
          <Button asChild variant="ghost">
            <Link href="/pricing/deals">Back to deals</Link>
          </Button>
        </div>
      </Card>
    );
  }

  const canStart = deal.status === "DRAFT" || deal.status === "SCHEDULED";
  const canEnd = deal.status === "ACTIVE";
  const canRunAgain = deal.status === "ENDED";

  const doStart = () => {
    const promise = startDeal.mutateAsync(deal.id);
    toast.promise(promise, {
      loading: "Starting the deal…",
      // A 200 is not a success on its own — read the per-target counts.
      success: (res) =>
        res.targetsFailed > 0
          ? `Started with ${res.targetsFailed} of ${res.results.length} targets not applied — see the table.`
          : `Deal started — ${res.targetsStarted} target${res.targetsStarted === 1 ? "" : "s"} live.`,
      error: (err) => conflictMessage(err, "Couldn’t start the deal."),
    });
    promise.then(() => setConfirmStart(false)).catch(() => refetch());
  };

  const doEnd = () => {
    const promise = endDeal.mutateAsync(deal.id);
    toast.promise(promise, {
      loading: "Ending the deal…",
      // The backend counts only items sent to base; items that moved to a
      // standing markup rule are not in the response.
      success: (res) =>
        `Deal ended — ${res.variantsReset} variant${res.variantsReset === 1 ? "" : "s"} and ${res.partsReset} part${res.partsReset === 1 ? "" : "s"} back to base price. Any others moved to their standing markup rule.`,
      error: (err) => conflictMessage(err, "Couldn’t end the deal."),
    });
    promise.then(() => setConfirmEnd(false)).catch(() => refetch());
  };

  const doDelete = () => {
    const promise = deleteDeal.mutateAsync(deal.id);
    toast.promise(promise, {
      loading: "Deleting the draft…",
      success: "Draft deleted. No price had changed.",
      error: (err) => conflictMessage(err, "Couldn’t delete the deal."),
    });
    promise
      .then(() => {
        setConfirmDelete(false);
        router.push("/pricing/deals");
      })
      .catch(() => refetch());
  };

  return (
    <Card className="gap-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2.5 text-lg font-semibold tracking-tight">
            {deal.name}
            <DealStatusBadge status={deal.status} />
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {deal.dealId} · created {formatDealTime(deal.createdAt)}
          </p>
        </div>
        {canWrite && canStart && (
          <>
            <Button
              variant="ghost"
              onClick={() => setConfirmDelete(true)}
              className="h-10 rounded-lg font-medium text-destructive-ink hover:text-destructive-ink"
            >
              <AppIcon icon="solar:trash-bin-trash-linear" className="mr-2 size-5" />
              Delete
            </Button>
            <Button asChild variant="outline" className="h-10 rounded-lg font-medium">
              <Link href={`/pricing/deals/${deal.id}/edit`}>
                <AppIcon icon="solar:pen-linear" className="mr-2 size-5" />
                Edit
              </Link>
            </Button>
            <Button onClick={() => setConfirmStart(true)} className="h-10 rounded-lg px-5 font-semibold">
              <AppIcon icon="solar:play-circle-linear" className="mr-2 size-5" />
              Start deal
            </Button>
          </>
        )}
        {canWrite && canEnd && (
          <Button asChild variant="outline" className="h-10 rounded-lg font-medium">
            <Link href={`/pricing/deals/${deal.id}/edit`}>
              <AppIcon icon="solar:pen-linear" className="mr-2 size-5" />
              Edit
            </Link>
          </Button>
        )}
        {canWrite && canEnd && (
          <Button
            onClick={() => setConfirmEnd(true)}
            variant="outline"
            className="h-10 rounded-lg font-medium"
          >
            <AppIcon icon="solar:stop-circle-linear" className="mr-2 size-5" />
            End deal
          </Button>
        )}
        {canWrite && canRunAgain && (
          <Button asChild className="h-10 rounded-lg px-5 font-semibold">
            <Link href={runAgainHref(deal.id)}>
              <AppIcon icon="solar:restart-linear" className="mr-2 size-5" />
              Run again
            </Link>
          </Button>
        )}
      </div>

      <DealRail deal={deal} others={others} now={now} />

      <DealSummary deal={deal} />

      {canStart && <DealPriceCheck deal={deal} />}

      {startResult && startResult.targetsFailed > 0 && (
        <PartialStartNotice failed={startResult.targetsFailed} total={startResult.results.length} />
      )}

      {editResult && (
        <EditOutcomeNotice
          outcome={editResult}
          names={{ categories, brands, partTypes }}
        />
      )}

      <section className="overflow-hidden rounded-lg border border-border/70">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2.5">
          <h3 className="text-sm font-semibold tracking-tight">Targets</h3>
          <span className="text-xs font-medium text-muted-foreground">
            {deal.targets.length} in this deal
          </span>
        </div>
        <TargetsTable
          deal={deal}
          outcomes={rowOutcomes(startResult?.results, editResult?.results)}
          names={{ categories, brands, partTypes }}
        />
      </section>

      {/* Said once, where someone would otherwise go hunting for a button. */}
      <p className="text-xs font-medium text-muted-foreground">
        {canStart
          ? "You can edit or delete this draft until you start it. Once it is running, you can still edit it, and every save changes prices at once."
          : canEnd
            ? "Edit adds, removes or reprices targets while the deal runs. Prices change as soon as you save. End takes everything off sale for good."
            : "An ended deal can’t be edited or restarted. Run again copies it into a new draft, so you can set a new end time and start it."}
      </p>

      <ConfirmModal
        isOpen={confirmStart}
        onClose={() => setConfirmStart(false)}
        onConfirm={doStart}
        title="Start this deal?"
        description={`This applies the discount to all ${deal.targets.length} target${deal.targets.length === 1 ? "" : "s"} and prices change immediately. A target already covered by another rule will be skipped, and the table will say which.`}
        confirmText="Start deal"
        isPending={startDeal.isPending}
      />

      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={doDelete}
        title="Delete this draft?"
        description={`“${deal.name}” and its ${deal.targets.length} target${deal.targets.length === 1 ? "" : "s"} are removed for good. It never started, so no price changes.`}
        confirmText="Delete draft"
        variant="destructive"
        isPending={deleteDeal.isPending}
      />

      <ConfirmModal
        isOpen={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        onConfirm={doEnd}
        title="End this deal?"
        description="Every price this deal changed goes back to its standing markup rule, or to base price when no rule matches. The deal is closed for good — there is no re-starting it. To change the end time, cancel and use Edit instead. To run the same sale again later, use Run again on the ended deal."
        confirmText="End deal"
        variant="destructive"
        isPending={endDeal.isPending}
      />
    </Card>
  );
}

/** The facts above the table: timing, coupons, and how many rules are live. */
function DealSummary({ deal }: { deal: DealDetail }) {
  const expiry = dealExpiry(deal.expiresAt);
  const start = dealStart(deal.startsAt);
  const counts = liveRuleCounts(deal);
  const started = counts === null ? null : counts.product + counts.part;

  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
      <Fact label="Timing">
        {deal.status === "SCHEDULED" && start.state === "future" ? (
          <>
            Starts {formatDealTime(start.at)}
            <Note>
              The sweep runs every five minutes, so it may go live slightly
              after this.
            </Note>
          </>
        ) : expiry.state === "future" ? (
          <>
            Ends {formatDealTime(expiry.at)}
            <Note>{formatDealDistance(expiry.at)}</Note>
          </>
        ) : expiry.state === "past" ? (
          <>
            Ended {formatDealDistance(expiry.at)}
            {deal.status === "ACTIVE" && (
              <Note>
                Still marked Active — prices reset on the next five-minute
                sweep.
              </Note>
            )}
          </>
        ) : (
          <>
            No end time
            <Note>Runs until someone ends it.</Note>
          </>
        )}
      </Fact>

      <Fact label="Coupons">
        {deal.allowCouponStacking ? (
          <>
            Codes allowed
            <Note>A discount code stacks on top of the sale price.</Note>
          </>
        ) : (
          <>
            Codes blocked
            <Note>
              Blocked on the whole basket, not just the sale item, for any cart
              containing something this deal covers.
            </Note>
          </>
        )}
      </Fact>

      <Fact label="Live rules">
        {started === null ? (
          <>
            Unknown
            <Note>The server did not report rule counts.</Note>
          </>
        ) : (
          <>
            {started} of {deal.targets.length}
            <Note>
              {counts?.product ?? 0} product · {counts?.part ?? 0} part
            </Note>
          </>
        )}
      </Fact>
    </div>
  );
}

function PartialStartNotice({
  failed,
  total,
}: {
  failed: number;
  total: number;
}) {
  return (
    <div
      role="alert"
      className="space-y-1 rounded-lg border border-warning/50 bg-warning/10 p-4"
    >
      <p className="text-sm font-semibold text-warning-ink">
        {failed} of {total} targets did not start
      </p>
      <p className="text-xs font-medium text-muted-foreground">
        The rest are live. A target usually fails because another rule already
        covers exactly that scope — end or cancel that rule, then create a new
        deal for the targets that missed. This deal cannot be re-started.
      </p>
    </div>
  );
}

/** What the last start or edit did to one row of the targets table. */
interface RowOutcome {
  success: boolean;
  /** The badge: "Live", "Added", "Updated", "Skipped", "Not added"… */
  label: string;
  error?: string;
}

/**
 * Per-row outcomes, keyed by index into the CURRENT targets list.
 *
 * An edit result wins over a start result: the edit drops the start result
 * from the cache anyway. A `removed` edit result is left out: its index points
 * into the list before the edit, so `EditOutcomeNotice` reports it instead.
 */
function rowOutcomes(
  start: DealStartResult[] | undefined,
  edit: DealEditResult[] | undefined,
): Map<number, RowOutcome> | undefined {
  if (edit) {
    const map = new Map<number, RowOutcome>();
    for (const r of edit) {
      if (r.action === "removed") continue;
      map.set(r.index, {
        success: r.success,
        error: r.error,
        label: r.success
          ? { added: "Added", updated: "Updated", unchanged: "Live" }[r.action]
          : r.action === "added"
            ? "Not added"
            : "Not changed",
      });
    }
    return map;
  }
  if (start) {
    return new Map(
      start.map((r) => [
        r.index,
        { success: r.success, error: r.error, label: r.success ? "Live" : "Skipped" },
      ]),
    );
  }
  return undefined;
}

/**
 * After an edit of a running deal: what failed, and the removals, which the
 * table cannot show because they are no longer in the list.
 */
function EditOutcomeNotice({
  outcome,
  names,
}: {
  outcome: DealEditOutcome;
  names: Parameters<typeof targetScopeLabel>[1];
}) {
  const removed = outcome.results.filter((r) => r.action === "removed");
  const failedRemovals = removed.filter((r) => !r.success);
  const ok = (action: DealEditResult["action"]) =>
    outcome.results.filter((r) => r.action === action && r.success).length;
  const done = describeDealEditPlan({
    added: ok("added"),
    removed: ok("removed"),
    updated: ok("updated"),
    unchanged: 0,
  });
  const warn = outcome.targetsFailed > 0 || !!outcome.ruleTermsError;

  return (
    <div
      role={warn ? "alert" : "status"}
      className={
        warn
          ? "space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-4"
          : "space-y-1 rounded-lg border border-border bg-muted/20 p-4"
      }
    >
      <p
        className={
          warn
            ? "text-sm font-semibold text-warning-ink"
            : "text-sm font-semibold text-foreground"
        }
      >
        {outcome.targetsFailed > 0
          ? `${outcome.targetsFailed} change${outcome.targetsFailed === 1 ? "" : "s"} from your last edit did not apply`
          : `Last edit: ${done || "no target changed"}`}
      </p>

      {outcome.targetsFailed > 0 && (
        <p className="text-xs font-medium text-muted-foreground">
          The other changes are live. A failed target keeps its old price. The
          table marks targets that were not added or changed; save the deal
          again to retry them. A target fails most often because another
          deal, hunt drop or flash sale already covers exactly that scope.
        </p>
      )}

      {failedRemovals.length > 0 && (
        <ul className="space-y-1">
          {failedRemovals.map((r) => {
            const target = r.index >= 0 ? outcome.previousTargets[r.index] : undefined;
            return (
              <li key={`${r.index}-${r.ruleId ?? ""}`} className="text-xs font-medium">
                <span className="text-foreground">
                  Still on sale:{" "}
                  {target ? targetScopeLabel(target, names) : `rule ${r.ruleId ?? "with no target"}`}
                </span>
                {r.error && <span className="text-warning-ink"> · {r.error}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {outcome.ruleTermsError && (
        <p className="text-xs font-medium text-muted-foreground">
          The new end time or coupon rule did not reach the live prices. Save
          the deal again to repair it.{" "}
          <span className="text-warning-ink">{outcome.ruleTermsError}</span>
        </p>
      )}
    </div>
  );
}

function TargetsTable({
  deal,
  outcomes,
  names,
}: {
  deal: DealDetail;
  outcomes?: Map<number, RowOutcome>;
  names: Parameters<typeof targetScopeLabel>[1];
}) {
  const failed = failedTargetCount(deal);

  return (
    <div className="divide-y divide-border/50">
      {deal.targets.map((target, index) => (
        <TargetRow
          key={`${target.entityType}-${index}`}
          index={index}
          target={target}
          result={outcomes?.get(index)}
          names={names}
          status={deal.status}
        />
      ))}

      {/* After a reload the per-target results are gone, but the shortfall
          between targets and live rules is stored on the deal — so the page can
          still say how many missed, even when it can no longer say which. */}
      {!outcomes && failed !== null && failed > 0 && (
        <p className="bg-warning/5 px-5 py-3 text-xs font-medium text-warning-ink">
          {failed} of {deal.targets.length} targets are not live rules. Which
          ones is only reported at the moment a deal is started or edited, and
          that was not this session. Saving the deal again retries them.
        </p>
      )}
    </div>
  );
}

function TargetRow({
  index,
  target,
  result,
  names,
  status,
}: {
  index: number;
  target: DealTarget;
  result?: RowOutcome;
  names: Parameters<typeof targetScopeLabel>[1];
  status: Deal["status"];
}) {
  const notStarted = status === "DRAFT" || status === "SCHEDULED";

  return (
    <div className="flex flex-wrap items-start gap-4 px-4 py-3">
      <span className="mt-0.5 font-mono text-xs font-semibold text-muted-foreground">
        {String(index + 1).padStart(2, "0")}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground">
            {targetScopeLabel(target, names)}
          </span>
          <Badge variant="muted" className="rounded-md py-0.5 text-xs">
            {entityLabel(target)}
          </Badge>
        </div>
        {/* Prose from the server, rendered verbatim: the blocking rule is named
            inside the sentence and there is no structured field carrying it. */}
        {result?.error && (
          <p className="mt-1 text-xs font-medium text-warning-ink">
            {result.error}
          </p>
        )}
      </div>

      <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
        −{Math.abs(target.markupPercentage)}%
      </span>

      <span className="w-28 shrink-0 text-right">
        {notStarted ? (
          <Badge variant="muted" className="rounded-full py-0.5 text-xs">
            Not started
          </Badge>
        ) : result ? (
          <Badge
            variant={result.success ? "success" : "warning"}
            className="rounded-full py-0.5 text-xs font-semibold"
          >
            {result.label}
          </Badge>
        ) : (
          <Badge variant="outline" className="rounded-full py-0.5 text-xs">
            {status === "ENDED" ? "Ended" : "Applied"}
          </Badge>
        )}
      </span>
    </div>
  );
}

/**
 * A 409 here is not really a failure: it means the deal moved on without us —
 * someone else started or ended it, or the five-minute sweep did. Say that, and
 * let the caller refetch, rather than offering a retry that will fail the same
 * way.
 */
function conflictMessage(err: unknown, fallback: string): string {
  const message = dealErrorMessage(err, fallback);
  if (err instanceof ApiError && err.status === 409) {
    return `${message} The page has been refreshed.`;
  }
  return message;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 bg-card p-3">
      <p className="text-xs font-semibold text-muted-foreground">
        {label}
      </p>
      <div className="text-sm font-semibold text-foreground">{children}</div>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-0.5 text-xs font-medium text-muted-foreground">{children}</p>
  );
}
