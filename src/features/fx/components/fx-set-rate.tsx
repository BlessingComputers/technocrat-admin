"use client";

import { useId, useState } from "react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { CountdownConfirmButton } from "@/components/shared/countdown-confirm-button";
import { getErrorMessage } from "@/lib/api/error-message";
import { cn } from "@/lib/utils/cn";

import { useFxApplyRate, useFxPreview, useFxRollback, useFxStatus } from "../api/fx.queries";
import type { FxPreview } from "../types/fx";
import {
  formatNaira,
  parseOfficialRate,
  previewMovers,
  rateSourceMismatch,
  rollbackTarget,
  suggestedOfficialRate,
} from "../utils/fx-controls";
import { formatChange, formatRate, toNum } from "../utils/fx-format";

const SCHEDULED: Record<string, string> = {
  INITIALIZE: "set up the dollar prices",
  APPLY: "change prices at once",
  SKIP: "change nothing, because the move is below the minimum or a fall is not allowed",
  HOLD_FOR_APPROVAL: "wait for approval, because the move is above the approval limit",
};

function plural(n: number, noun: string): string {
  return `${n.toLocaleString("en-GB")} ${noun}${n === 1 ? "" : "s"}`;
}

function PreviewResult({ preview }: { preview: FxPreview }) {
  const movers = previewMovers(preview);
  const linked = preview.products.linked + preview.parts.linked;
  const scheduled = SCHEDULED[preview.scheduledAction];

  return (
    <div className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Pricing rate{" "}
          <span className="text-lg font-semibold tabular-nums text-foreground">
            {formatRate(preview.rate)}
          </span>{" "}
          ({formatRate(preview.officialRate)} plus a gap of {preview.gapPercent}%)
        </p>
        {preview.firstSetUp ? (
          <p className="text-sm text-foreground/80">
            This is the first rate. Linked items get their dollar prices, and no
            price changes.
          </p>
        ) : (
          <p className="text-sm text-foreground/80">
            <span className="tabular-nums">{formatChange(preview.changePercent)}</span> from the
            rate now, {formatRate(preview.appliedRate)}.
          </p>
        )}
      </div>

      {linked === 0 ? (
        <p className="text-sm text-muted-foreground">
          No item follows the dollar yet, so no price changes.
        </p>
      ) : (
        <p className="text-sm text-foreground/80">
          {plural(preview.products.variantsChanged, "product price")} and{" "}
          {plural(preview.parts.partsChanged, "part price")} change. Linked:{" "}
          {plural(preview.products.linked, "product")} and {plural(preview.parts.linked, "part")}.
        </p>
      )}

      {movers.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">Biggest moves</p>
          <ul className="divide-y divide-border">
            {movers.map((m) => (
              <li key={`${m.kind}-${m.id}`} className="space-y-0.5 py-2 text-sm">
                <p className="truncate text-foreground" title={m.name}>
                  {m.name}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span>
                    {m.kind} · {m.sku}
                  </span>
                  <span className="tabular-nums">
                    {formatNaira(m.oldPrice)} →{" "}
                    <span className="font-medium text-foreground">{formatNaira(m.newPrice)}</span>
                  </span>
                  <span
                    className={cn(
                      "tabular-nums",
                      m.changePercent >= 0 ? "text-warning-ink" : "text-success-ink",
                    )}
                  >
                    {formatChange(m.changePercent)}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {scheduled && (
        <p className="text-xs text-muted-foreground">
          For comparison: a scheduled check with this rate would {scheduled}.
        </p>
      )}
    </div>
  );
}

/**
 * Set the official rate by hand: preview first, then apply after a 5-second
 * countdown. Also "Undo last change". SUPER_ADMIN only: the caller renders
 * this for super admins alone. A rate set here does not wait for approval.
 */
export function FxSetRate() {
  const ids = useId();
  const { data } = useFxStatus();
  const preview = useFxPreview();
  const apply = useFxApplyRate();
  const rollback = useFxRollback();

  // Empty until the staff member types; until then the field shows the rate
  // the scheduled check would use.
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);

  const suggested = data ? suggestedOfficialRate(data) : null;
  const mismatch = data ? rateSourceMismatch(data.sources) : null;
  const input = typed ?? (suggested != null ? String(suggested) : "");
  const parsed = parseOfficialRate(input);
  const gap = toNum(data?.settings.gapPercent) ?? 0;
  const undoTo = rollbackTarget(data?.lastApplied ?? null);

  // A preview counts only for the rate still in the field.
  const shown =
    preview.data && parsed.ok && preview.data.officialRate === parsed.value ? preview.data : null;

  function runPreview() {
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    preview.mutate(parsed.value, {
      onError: (err) => setError(getErrorMessage(err, "The preview did not load.")),
    });
  }

  function runApply() {
    if (!shown) return;
    apply.mutate(shown.officialRate, {
      onSuccess: () => {
        preview.reset();
        setTyped(null);
        toast.success(`Applying the ${formatRate(shown.rate)} rate. The history shows when it ends.`);
      },
      onError: (err) => toast.error(getErrorMessage(err, "The rate was not applied.")),
    });
  }

  function runUndo() {
    rollback.mutate(undefined, {
      onSuccess: () => {
        setUndoOpen(false);
        toast.success("Going back to the previous rate. The history shows when it ends.");
      },
      onError: (err) => {
        setUndoOpen(false);
        toast.error(getErrorMessage(err, "The change was not undone."));
      },
    });
  }

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-ink">
            <AppIcon icon="solar:tuning-2-linear" className="size-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">Set the rate</h2>
            <p className="text-sm text-muted-foreground">
              Type the official rate. The gap of {gap}% is added. A rate you set
              here changes prices at once, with no approval step.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${ids}-rate`} className="text-xs font-semibold text-muted-foreground">
            Official rate (₦ for $1)
          </Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id={`${ids}-rate`}
              inputMode="decimal"
              value={input}
              onChange={(e) => {
                setTyped(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && runPreview()}
              aria-invalid={!!error}
              aria-describedby={`${ids}-rate-hint`}
              className="h-10 max-w-[200px] tabular-nums"
            />
            <Button variant="outline" onClick={runPreview} disabled={preview.isPending}>
              <AppIcon icon="solar:eye-linear" className="mr-2 size-4" />
              {preview.isPending ? "Loading…" : "Preview"}
            </Button>
          </div>
          <p
            id={`${ids}-rate-hint`}
            className={cn("text-xs", error ? "text-destructive-ink" : "text-muted-foreground")}
          >
            {error ??
              (typed == null && suggested != null
                ? "Filled in from the last check."
                : typed == null && mismatch
                  ? "Not filled in: the rate checks and this server use different rates. See the warning above."
                  : "From ₦100 to ₦100,000.")}
          </p>
        </div>

        {shown && <PreviewResult preview={shown} />}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button
            variant="ghost"
            onClick={() => setUndoOpen(true)}
            disabled={undoTo == null || rollback.isPending}
            title={undoTo == null ? "There is no applied change to undo." : undefined}
          >
            <AppIcon icon="solar:undo-left-round-linear" className="mr-2 size-4" />
            {undoTo == null ? "Nothing to undo" : `Undo: back to ${formatRate(undoTo)}`}
          </Button>
          <CountdownConfirmButton
            onConfirm={runApply}
            disabled={!shown || apply.isPending}
            words={{ counting: "Applying", plain: "Applies" }}
          >
            {shown ? `Apply ${formatRate(shown.rate)}` : "Preview first"}
          </CountdownConfirmButton>
        </div>
      </CardContent>

      <ConfirmModal
        isOpen={undoOpen}
        onClose={() => setUndoOpen(false)}
        onConfirm={runUndo}
        title={undoTo == null ? "Undo the last change?" : `Go back to ${formatRate(undoTo)}?`}
        description="Every item that follows the dollar gets the price it had at that rate. Customers see the change at once."
        confirmText="Undo"
        variant="destructive"
        isPending={rollback.isPending}
      />
    </Card>
  );
}
