"use client";

import { useState } from "react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { getErrorMessage } from "@/lib/api/error-message";

import { useFxDecideLog, useFxStatus } from "../api/fx.queries";
import type { FxLog } from "../types/fx";
import { decideErrorMessage } from "../utils/fx-controls";
import { formatChange, formatRate, toNum } from "../utils/fx-format";

/**
 * Approve or reject a run that waits for approval. SUPER_ADMIN only: the
 * caller renders this for super admins alone. A 400 means someone else
 * decided first; the hook refreshes the page either way.
 */
export function FxDecideButtons({ log, size = "sm" }: { log: FxLog; size?: "sm" | "xs" }) {
  const decide = useFxDecideLog();
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null);
  const rate = formatRate(log.rateUsdNgn);

  function run(approve: boolean) {
    decide.mutate(
      { logId: log.id, approve },
      {
        onSuccess: () => {
          setConfirm(null);
          toast.success(
            approve
              ? `Approved. Prices move to the ${rate} rate in a few seconds.`
              : "Rejected. Prices stay as they are.",
          );
        },
        onError: (err) => {
          setConfirm(null);
          toast.error(
            decideErrorMessage(err) ?? getErrorMessage(err, "The decision was not saved."),
          );
        },
      },
    );
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size={size} onClick={() => setConfirm("approve")} disabled={decide.isPending}>
          <AppIcon icon="solar:check-circle-linear" className="mr-1.5 size-4" />
          Approve
        </Button>
        <Button
          size={size}
          variant="outline"
          onClick={() => setConfirm("reject")}
          disabled={decide.isPending}
        >
          <AppIcon icon="solar:close-circle-linear" className="mr-1.5 size-4" />
          Reject
        </Button>
      </div>
      <ConfirmModal
        isOpen={confirm === "approve"}
        onClose={() => setConfirm(null)}
        onConfirm={() => run(true)}
        title={`Approve the ${rate} rate?`}
        description="Every item that follows the dollar gets a new price. Customers see the new prices at once."
        confirmText="Approve"
        isPending={decide.isPending}
      />
      <ConfirmModal
        isOpen={confirm === "reject"}
        onClose={() => setConfirm(null)}
        onConfirm={() => run(false)}
        title={`Reject the ${rate} rate?`}
        description="No price changes. The next scheduled check decides again."
        confirmText="Reject"
        variant="destructive"
        isPending={decide.isPending}
      />
    </>
  );
}

/**
 * The run that waits for approval, if there is one. The backend keeps one at
 * a time: a newer one replaces it (SUPERSEDED). Shown to every reader, so
 * other staff know why prices did not move.
 */
export function FxPendingApproval({ canAct }: { canAct: boolean }) {
  const { data } = useFxStatus();
  const log = data?.pendingApproval;
  if (!data || !log) return null;

  const limit = toNum(data.settings.approvalThresholdPercent);

  return (
    <Card className="border-warning/40 bg-warning/[0.05]">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning-ink">
            <AppIcon icon="solar:hourglass-linear" className="size-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">
              A rate change waits for approval
            </h2>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold tabular-nums text-foreground">
                {formatRate(log.rateUsdNgn)}
              </span>{" "}
              from {formatRate(log.previousRateUsdNgn)} (
              <span className="tabular-nums">{formatChange(log.rateChangePercent)}</span>). It
              moved more than the approval limit
              {limit != null ? ` of ${limit}%` : ""}, so no price changed yet.
            </p>
            {!canAct && (
              <p className="text-xs text-muted-foreground">
                A super admin must approve or reject it.
              </p>
            )}
          </div>
        </div>
        {canAct && <FxDecideButtons log={log} />}
      </CardContent>
    </Card>
  );
}
