import { TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatPrice } from "@/lib/utils/format";
import {
  formatPct,
  pctTone,
  type PriceBreakdown,
  type PriceRange,
} from "@/lib/utils/price-breakdown";

const MONEY =
  "font-mono text-sm tracking-tight tabular-nums whitespace-nowrap";

const TONE_VARIANT = {
  up: "info",
  down: "success",
  none: "muted",
  mixed: "outline",
} as const;

const TONE_TITLE = {
  up: "Markup rule raises the base price",
  down: "Discount or running deal lowers the base price",
  none: "No markup: the storefront sells at the base price",
  mixed: "Variants get different rules: some up, some down",
} as const;

function money(r: PriceRange): string {
  return r.min === r.max
    ? formatPrice(r.min)
    : `${formatPrice(r.min)} – ${formatPrice(r.max)}`;
}

function signedMoney(n: number): string {
  if (n === 0) return "";
  return `${n > 0 ? "+" : "−"}${formatPrice(Math.abs(n))}`;
}

interface PriceBreakdownCellsProps {
  breakdown: PriceBreakdown | null;
  /** Shown in all three cells when nothing has a price. */
  emptyLabel?: string;
}

/**
 * Three list cells: Base price | Markup | Storefront price. The base is what
 * staff type; the storefront price is what customers pay (markup rule or
 * running deal applied by the backend). Admin-only: never reuse on the
 * storefront, where a markup must not show.
 */
export function PriceBreakdownCells({
  breakdown: b,
  emptyLabel = "—",
}: PriceBreakdownCellsProps) {
  if (!b) {
    return (
      <>
        {[0, 1, 2].map((i) => (
          <TableCell key={i}>
            <span className="text-xs font-medium text-muted-foreground">
              {emptyLabel}
            </span>
          </TableCell>
        ))}
      </>
    );
  }

  const tone = pctTone(b.pct);

  return (
    <>
      {/* Base price */}
      <TableCell className={`${MONEY} text-muted-foreground`}>
        {money(b.base)}
        {b.missingBase && (
          <span
            className="block font-sans text-xs tracking-normal text-muted-foreground/80"
            title="No base price saved on this item. The storefront price stands in until someone saves the price again."
          >
            No base saved
          </span>
        )}
      </TableCell>

      {/* Markup */}
      <TableCell>
        <div className="flex flex-col items-start gap-0.5">
          <Badge
            variant={TONE_VARIANT[tone]}
            title={TONE_TITLE[tone]}
            className="whitespace-nowrap rounded-md px-1.5 py-0 font-mono text-xs tabular-nums"
          >
            {formatPct(b.pct)}
          </Badge>
          {b.amount != null && b.amount !== 0 && (
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
              {signedMoney(b.amount)}
            </span>
          )}
        </div>
      </TableCell>

      {/* Storefront price */}
      <TableCell className={`${MONEY} font-semibold text-foreground`}>
        {money(b.shelf)}
      </TableCell>
    </>
  );
}
