"use client";

import { useState } from "react";
import { toast } from "react-hot-toast";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { MetaLabel } from "@/components/shared/meta-label";
import { getErrorMessage } from "@/lib/api/error-message";

import { useFxCheckNow, useFxRunWatcher, useFxStatus } from "../api/fx.queries";
import {
  RATE_SOURCE_LABELS,
  checkRateSource,
  latestFetch,
  rateSourceMismatch,
  scheduleLabel,
  sourceLabel,
} from "../utils/fx-controls";
import { formatRate, toNum } from "../utils/fx-format";

function when(iso: string | null): string {
  if (!iso) return "never";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="space-y-1 rounded-lg border border-border px-4 py-3">
      <MetaLabel className="block text-muted-foreground">{label}</MetaLabel>
      <p className="text-xl font-semibold tabular-nums tracking-tight text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/**
 * The rate prices follow now, the newest check, and "Check rate now" for
 * super admins. Also watches for a running change, so the card and the price
 * lists refresh when it ends.
 */
export function FxRateCard({ canAct }: { canAct: boolean }) {
  const { data, isLoading, isError } = useFxStatus();
  const busy = useFxRunWatcher();
  const check = useFxCheckNow();
  const [confirmCheck, setConfirmCheck] = useState(false);

  function checkNow() {
    check.mutate(undefined, {
      onSuccess: () => {
        setConfirmCheck(false);
        toast.success("Rate check started. The result shows in the history in a few seconds.");
      },
      onError: (err) => {
        setConfirmCheck(false);
        toast.error(getErrorMessage(err, "The rate check did not start."));
      },
    });
  }

  const s = data?.settings;
  const fetch = data ? latestFetch(data.latestRates) : null;
  const gap = toNum(s?.gapPercent) ?? 0;
  const official = toNum(s?.appliedOfficialRate);
  const minChange = toNum(s?.minChangePercent);
  const approvalLimit = toNum(s?.approvalThresholdPercent);
  // The checks run in the worker, so the card names the worker's source.
  const followsMiden = data ? checkRateSource(data.sources) === "miden" : false;
  const mismatch = data ? rateSourceMismatch(data.sources) : null;

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-ink">
              <AppIcon icon="solar:graph-up-linear" className="size-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold text-foreground">Rate</h2>
              <p className="text-sm text-muted-foreground">
                {data ? `Checks run at ${scheduleLabel(data.schedule)}.` : "The rate prices follow now."}
              </p>
            </div>
          </div>
          {s && (
            <Badge variant={s.autoUpdateEnabled ? "success" : "muted"}>
              Auto-update {s.autoUpdateEnabled ? "on" : "off"}
            </Badge>
          )}
        </div>

        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-[88px] rounded-lg" />
            <Skeleton className="h-[88px] rounded-lg" />
            <Skeleton className="h-[88px] rounded-lg" />
          </div>
        ) : isError || !data || !s ? (
          <p className="text-sm text-muted-foreground">The rate is not available right now.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat
                label="Pricing rate"
                value={s.appliedRate == null ? "Not set up" : formatRate(s.appliedRate)}
                sub={s.appliedAt ? `Applied ${when(s.appliedAt)}` : "No rate applied yet"}
              />
              <Stat
                label="Official rate"
                value={official == null ? "—" : formatRate(official)}
                sub={`Plus a gap of ${gap}%`}
              />
              <Stat
                label="Prices follow"
                value={followsMiden ? "Miden" : "Official rate"}
                sub={
                  followsMiden
                    ? `Held when Miden is over ${data.sources.midenMaxGapPercent}% from official`
                    : "Open Exchange Rates, then ExchangeRate-API"
                }
              />
            </div>

            {mismatch && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-3"
              >
                <AppIcon icon="solar:danger-triangle-linear" className="mt-0.5 size-4 shrink-0 text-warning-ink" />
                <div className="space-y-1 text-sm text-foreground/80">
                  <p className="font-medium text-foreground">The rate checks and this page use different rates.</p>
                  <p>
                    The checks follow {RATE_SOURCE_LABELS[mismatch.checks]}, but the server behind
                    this page reads {RATE_SOURCE_LABELS[mismatch.server]}. Do not set a rate by hand
                    until the backend developer sets <code className="text-xs">FX_RATE_SOURCE</code> the
                    same on the API and the worker.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">
                Last check, {when(s.lastFetchedAt)}
              </p>
              {fetch ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {fetch.rows.map((r) => (
                    <li key={r.id} className="text-muted-foreground">
                      {sourceLabel(r.source)}{" "}
                      <span className="font-medium tabular-nums text-foreground">
                        {formatRate(r.rateUsdNgn)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No rate fetched yet.</p>
              )}
            </div>

            {s.lastFetchError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-3">
                <AppIcon icon="solar:danger-triangle-linear" className="mt-0.5 size-4 shrink-0 text-warning-ink" />
                <p className="text-sm text-foreground/80">
                  The last check failed: {s.lastFetchError}
                </p>
              </div>
            )}

            {busy && (
              <p className="flex items-center gap-2 text-sm text-info-ink">
                <AppIcon icon="solar:hourglass-linear" className="size-4" />
                A rate change is running. This page updates when it ends.
              </p>
            )}

            {!s.autoUpdateEnabled && (
              <p className="text-xs text-muted-foreground">
                Auto-update is off, so the scheduled checks only record the rate.
                &ldquo;Check rate now&rdquo; and a rate set by hand still change prices.
              </p>
            )}
          </>
        )}

        {canAct && (
          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={() => setConfirmCheck(true)}
              disabled={check.isPending || !data}
            >
              <AppIcon icon="solar:refresh-linear" className="mr-2 size-4" />
              {check.isPending ? "Starting…" : "Check rate now"}
            </Button>
          </div>
        )}
      </CardContent>

      {/* The backend: a check by hand "still reprices when auto-update is
          off, since a person asked" (fx.docs.ts). Say so before it runs. */}
      <ConfirmModal
        isOpen={confirmCheck}
        onClose={() => setConfirmCheck(false)}
        onConfirm={checkNow}
        title="Check the rate and apply the rules now?"
        description={`A check by hand can change prices, also when auto-update is off. A move of ${minChange ?? "the minimum"}% to ${approvalLimit ?? "the approval limit"}% changes prices at once. A bigger move waits for approval. A smaller move changes nothing.`}
        confirmText="Check now"
        isPending={check.isPending}
      />
    </Card>
  );
}
