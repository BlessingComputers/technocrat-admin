"use client";

import { Button } from "@/components/ui/button";
import { SkeletonRows } from "@/components/shared/skeletons";
import { ApiError } from "@/lib/api/error";
import { formatPrice } from "@/lib/utils/format";

import { useDealPriceCheck } from "../api/deals.queries";
import type { Deal } from "../types/deals";
import type { PriceCheck, PriceCheckItem } from "../utils/deal-price-check";

/**
 * "What customers will pay", on a deal that has not started: a dry run of
 * every target through the markup preview. It is there to catch two things
 * before Start deal moves prices:
 *
 * - a typo, such as 72% for 27%, by the lowest price and the largest cuts;
 * - items that would sell below their recorded cost. Since backend ask 63
 *   (#358) a deal skips the cost floor, so a large cut can sell at a loss.
 *
 * The "stop at their cost price" list only fills on a backend that still
 * floors deal prices at cost (before #358); then it says to tell the tech team.
 */
export function DealPriceCheck({ deal }: { deal: Deal }) {
  const { data, isLoading, isError, error, refetch, isFetching } = useDealPriceCheck(deal);

  return (
    <section className="overflow-hidden rounded-lg border border-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2.5">
        <h3 className="text-sm font-semibold tracking-tight">Price check</h3>
        <span className="text-xs font-medium text-muted-foreground">
          {data
            ? `${data.items.length} item${data.items.length === 1 ? "" : "s"} · a dry run, no price changes`
            : "A dry run, no price changes"}
        </span>
      </div>

      {isLoading ? (
        <div className="p-4">
          <SkeletonRows rows={3} rowHeight="h-9" />
        </div>
      ) : isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">
            {error instanceof ApiError && error.status === 403
              ? "The price check needs permission to read markup rules (priceMarkup:read, and partMarkup:read for parts)."
              : "Couldn’t run the price check."}
          </p>
          {!(error instanceof ApiError && error.status === 403) && (
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              Retry
            </Button>
          )}
        </div>
      ) : data && data.items.length === 0 ? (
        <p className="px-4 py-3 text-xs font-medium text-muted-foreground">
          Nothing in these targets is for sale now, so this deal would change no
          price. Check that the products are active and not hidden.
        </p>
      ) : data ? (
        <PriceCheckBody check={data} />
      ) : null}
    </section>
  );
}

function PriceCheckBody({ check }: { check: PriceCheck }) {
  return (
    <div className="space-y-4 p-4">
      {check.belowCost.length > 0 && (
        <Callout
          tone="danger"
          title={`${check.belowCost.length} item${check.belowCost.length === 1 ? "" : "s"} would sell below the recorded cost`}
          items={check.belowCost}
        >
          Check the percentage and the cost price of these items before you start
          the deal.
        </Callout>
      )}

      {check.heldAtCost.length > 0 && (
        <Callout
          tone="warning"
          title={`${check.heldAtCost.length} of ${check.items.length} products stop at their cost price`}
          items={check.heldAtCost}
        >
          The backend held these products at their recorded cost price.
          Customers see a smaller discount on them, or no discount when the
          cost price equals the base price. A deal should not stop at the cost
          price, so tell the tech team. Correct a cost price only if it is wrong.
        </Callout>
      )}

      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
        <div className="space-y-1 bg-card p-3">
          <p className="text-xs font-semibold text-muted-foreground">Lowest sale price</p>
          {check.lowest && (
            <>
              <p className="text-sm font-semibold tabular-nums">{formatPrice(check.lowest.dealPrice)}</p>
              <p className="truncate text-xs font-medium text-muted-foreground">{check.lowest.name}</p>
            </>
          )}
        </div>
        <div className="space-y-1 bg-card p-3">
          <p className="text-xs font-semibold text-muted-foreground">Largest cut</p>
          {check.biggestCuts[0] ? (
            <>
              <p className="text-sm font-semibold tabular-nums">
                {formatPrice(check.biggestCuts[0].currentPrice - check.biggestCuts[0].dealPrice)} off
              </p>
              <p className="truncate text-xs font-medium text-muted-foreground">
                {check.biggestCuts[0].name}
              </p>
            </>
          ) : (
            <p className="text-sm font-semibold">No item gets cheaper</p>
          )}
        </div>
      </div>

      {check.biggestCuts.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
            The largest cuts, against today’s price
          </p>
          <ItemTable items={check.biggestCuts} />
        </div>
      )}

      {check.covered > 0 && (
        <p className="text-xs font-medium text-muted-foreground">
          {check.covered} more item{check.covered === 1 ? "" : "s"} in a category or
          brand target keep the price of a more specific rule, so this deal does not
          change {check.covered === 1 ? "it" : "them"}.
        </p>
      )}
    </div>
  );
}

function Callout({
  tone,
  title,
  items,
  children,
}: {
  tone: "warning" | "danger";
  title: string;
  items: PriceCheckItem[];
  children: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className={
        tone === "danger"
          ? "space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3"
          : "space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3"
      }
    >
      <p
        className={
          tone === "danger"
            ? "text-sm font-semibold text-destructive-ink"
            : "text-sm font-semibold text-warning-ink"
        }
      >
        {title}
      </p>
      <p className="text-xs font-medium text-muted-foreground">{children}</p>
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-foreground">
          Show the {items.length === 1 ? "item" : `${items.length} items`}
        </summary>
        <div className="mt-2">
          <ItemTable items={items} showCost />
        </div>
      </details>
    </div>
  );
}

function ItemTable({ items, showCost = false }: { items: PriceCheckItem[]; showCost?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border/70 bg-card">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="px-3 py-2 font-semibold">Item</th>
            <th className="px-3 py-2 text-right font-semibold">Today</th>
            <th className="px-3 py-2 text-right font-semibold">On the deal</th>
            {showCost && <th className="px-3 py-2 text-right font-semibold">Cost price</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {items.map((item) => (
            <tr key={item.key}>
              <td className="max-w-0 truncate px-3 py-2 font-medium" title={item.name}>
                {item.name}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">
                {formatPrice(item.currentPrice)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                {formatPrice(item.dealPrice)}
              </td>
              {showCost && (
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">
                  {item.costPrice == null ? "—" : formatPrice(item.costPrice)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
