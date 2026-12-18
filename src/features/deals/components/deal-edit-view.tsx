"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { AppIcon } from "@/components/shared/app-icon";
import { SkeletonRows } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ApiError } from "@/lib/api/error";

import { useDeal } from "../api/deals.queries";
import type { DealDetail } from "../types/deals";
import { runAgainHref } from "../utils/deal-edit";
import { DealFormView } from "./deal-form-view";

/**
 * `/pricing/deals/[id]/edit`: load the deal, then hand it to the create form.
 *
 * A DRAFT, SCHEDULED or ACTIVE deal opens the form; for an ACTIVE one a save
 * changes prices (ask 62). An ENDED one gets a plain explanation instead of a
 * form whose save would come back 409.
 */
export function DealEditView({ dealId }: { dealId: string }) {
  return (
    <LoadedDeal dealId={dealId}>
      {(deal) =>
        deal.status === "ENDED" ? (
          <Blocked
            title="An ended deal can’t be edited"
            body="It is kept for the record. To run the same sale again, press Run again: it copies this deal into a new draft."
            backHref={`/pricing/deals?deal=${deal.id}`}
            action={{
              href: runAgainHref(deal.id),
              label: "Run again",
            }}
          />
        ) : (
          <DealFormView key={deal.id} deal={deal} />
        )
      }
    </LoadedDeal>
  );
}

/**
 * `/pricing/deals/new?from=<id>`: load a deal, usually an ENDED one, and fill
 * the create form with it. The save makes a new draft; the source is not
 * touched.
 */
export function DealCopyView({ sourceId }: { sourceId: string }) {
  return (
    <LoadedDeal dealId={sourceId}>
      {(deal) => <DealFormView key={`copy-${deal.id}`} copyOf={deal} />}
    </LoadedDeal>
  );
}

/** Load one deal, with the loading and error states both views share. */
function LoadedDeal({
  dealId,
  children,
}: {
  dealId: string;
  children: (deal: DealDetail) => ReactNode;
}) {
  const { data: deal, isLoading, isError, error, refetch } = useDeal(dealId);

  if (isLoading) {
    return (
      <Card className="mx-auto max-w-4xl p-6">
        <SkeletonRows rows={6} rowHeight="h-12" />
      </Card>
    );
  }

  if (isError || !deal) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <Blocked
        title={notFound ? "That deal is gone" : "Couldn’t load this deal"}
        body={
          notFound
            ? "It may have been deleted, or created against a different environment."
            : "Reading a deal needs the discounts:read permission."
        }
        onRetry={notFound ? undefined : () => refetch()}
      />
    );
  }

  return <>{children(deal)}</>;
}

function Blocked({
  title,
  body,
  onRetry,
  backHref = "/pricing/deals",
  action,
}: {
  title: string;
  body: string;
  onRetry?: () => void;
  backHref?: string;
  action?: { href: string; label: string };
}) {
  return (
    <Card className="mx-auto max-w-3xl items-center justify-center gap-3 py-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <AppIcon icon="solar:sale-linear" className="size-7" />
      </div>
      <div>
        <h3 className="text-base font-semibold tracking-tight text-foreground">
          {title}
        </h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {body}
        </p>
      </div>
      <div className="flex gap-3">
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Retry
          </Button>
        )}
        <Button asChild variant="ghost">
          <Link href={backHref}>Back to deals</Link>
        </Button>
        {action && (
          <Button asChild>
            <Link href={action.href}>{action.label}</Link>
          </Button>
        )}
      </div>
    </Card>
  );
}
