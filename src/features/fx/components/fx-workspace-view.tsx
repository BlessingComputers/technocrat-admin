"use client";

import { Card } from "@/components/ui/card";
import { AppIcon } from "@/components/shared/app-icon";
import { usePermissions } from "@/lib/auth/use-permissions";

import { FxPendingApproval } from "./fx-approval";
import { FxCoverageCard } from "./fx-coverage-card";
import { FxEmergencyTools } from "./fx-emergency";
import { FxHistory } from "./fx-history";
import { FxLinkForm } from "./fx-link-form";
import { FxRateCard } from "./fx-rate-card";
import { FxSetRate } from "./fx-set-rate";
import { FxSettingsCard } from "./fx-settings-form";
import { FxStandingLinks } from "./fx-standing-links";

/**
 * `/pricing/fx`: the rate prices follow and which items follow it (ask 45).
 * Reads need `products:read`. Everything that changes a rate, a setting or a
 * link is SUPER_ADMIN only, so those controls are hidden from everyone else;
 * other staff see the settings read-only. The backend's 403 is the real
 * boundary; this only decides what to show.
 *
 * The emergency tools (`live-rate`, `apply-scoped`, backend PR #384) sit
 * under the rate controls. Not here yet: the Miden compare (`miden-rate`).
 */
export function FxWorkspaceView() {
  const { can, isSuperAdmin } = usePermissions();

  if (!can("products:read")) {
    return (
      <Card className="items-center justify-center gap-3 py-16 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <AppIcon icon="solar:lock-keyhole-minimalistic-linear" className="size-7" />
        </div>
        <div>
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            No access to dollar pricing
          </h3>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            This screen needs the <code className="font-mono">products:read</code>{" "}
            permission. Ask a super admin to grant it.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <FxPendingApproval canAct={isSuperAdmin} />
      <div className={isSuperAdmin ? "grid items-start gap-6 lg:grid-cols-2" : undefined}>
        <FxRateCard canAct={isSuperAdmin} />
        {isSuperAdmin && <FxSetRate />}
      </div>
      {isSuperAdmin && <FxEmergencyTools />}
      <FxSettingsCard canEdit={isSuperAdmin} />
      <FxCoverageCard />
      {isSuperAdmin ? (
        <FxLinkForm />
      ) : (
        <p className="text-sm text-muted-foreground">
          Only a super admin can link or unlink items.
        </p>
      )}
      <FxStandingLinks canDelete={isSuperAdmin} />
      <FxHistory canAct={isSuperAdmin} />
    </div>
  );
}
