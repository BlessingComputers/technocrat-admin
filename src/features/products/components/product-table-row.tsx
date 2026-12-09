"use client";

import Link from "next/link";
import { TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AppIcon } from "@/components/shared/app-icon";
import { PriceAgeBadge } from "@/components/shared/price-age-badge";
import { PriceBreakdownCells } from "@/components/shared/price-breakdown-cells";
import { priceBreakdown } from "@/lib/utils/price-breakdown";
import { getProductSpecLine, getProductTitle } from "@/lib/utils/product-name";
import type { ProductSummary } from "../types/products";
import { SOURCE_LABEL } from "../constants/product-display";
import { ProductStockBadge } from "./product-stock-badge";

interface ProductTableRowProps {
  product: ProductSummary;
  selected: boolean;
  onToggleSelected: () => void;
  onToggleStatus: (product: ProductSummary) => void;
  onDelete: (product: ProductSummary) => void;
  onConfirmPrice: (product: ProductSummary) => void;
}

export function ProductTableRow({
  product: p,
  selected,
  onToggleSelected,
  onToggleStatus,
  onDelete,
  onConfirmPrice,
}: ProductTableRowProps) {
  const detailHref = `/catalogues/${p.id}`;
  const editHref = `/catalogues/${p.id}/edit`;
  // Supplier names are spec dumps, so the row showed one truncated string that
  // was mostly RAM and storage. Same split the storefront and the detail page
  // use: the name on the link, the specs on the line under it.
  const title = getProductTitle(p.name);
  const specLine = getProductSpecLine(p);
  // Base → markup → storefront, from every active variant. Rows without
  // variantPrices (never on /products/all) fall back to the shelf range.
  const breakdown = priceBreakdown(
    p.variantPrices ??
      [p.lowestPrice, p.highestPrice]
        .filter((n): n is number => typeof n === "number" && n > 0)
        .map((price) => ({ price })),
  );

  const dateAdded = p.createdAt
    ? new Date(p.createdAt).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

  return (
    <TableRow
      className="hover:bg-muted/30 border-b-border/40 data-[selected=true]:bg-primary/[0.04]"
      data-selected={selected}
    >
      {/* Selection */}
      <TableCell className="pl-4">
        <Checkbox
          checked={selected}
          onCheckedChange={onToggleSelected}
          aria-label={`Select ${p.name}`}
        />
      </TableCell>

      {/* Product details */}
      <TableCell>
        <div className="flex items-start gap-3 py-1.5">
          <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center shrink-0 border border-border overflow-hidden">
            {p.primaryImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={p.primaryImage}
                alt={p.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <AppIcon
                icon="solar:box-linear"
                className="size-5 text-muted-foreground/50"
              />
            )}
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <Link
              href={detailHref}
              title={p.name}
              className="block max-w-[280px] truncate text-left font-semibold text-sm leading-tight text-foreground hover:text-primary-ink hover:underline transition-colors"
            >
              {title}
            </Link>
            {specLine && (
              <span
                className="block max-w-[280px] truncate text-xs text-muted-foreground"
                title={specLine}
              >
                {specLine}
              </span>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-medium">
                {p.productId}
              </span>
              {p.brand?.name && (
                <Badge
                  variant="outline"
                  className="text-xs py-0 px-1.5"
                >
                  {p.brand.name}
                </Badge>
              )}
              {!p.primaryImage && (
                <Badge
                  variant="warning"
                  className="gap-1 text-xs py-0 px-1.5"
                  title="This product has no images — add them from its page"
                >
                  <AppIcon icon="solar:gallery-linear" className="size-2.5" />
                  No image
                </Badge>
              )}
            </div>
          </div>
        </div>
      </TableCell>

      {/* Category */}
      <TableCell>
        <Badge variant="muted" className="text-xs rounded-md py-0.5">
          {p.category?.name || "—"}
        </Badge>
      </TableCell>

      {/* Base price | Markup | Storefront price */}
      <PriceBreakdownCells breakdown={breakdown} />

      {/* Stock level */}
      <TableCell>
        <ProductStockBadge status={p.availabilityStatus} />
      </TableCell>

      {/* Source */}
      <TableCell>
        {p.sourcingType ? (
          <Badge
            variant="outline"
            className="text-xs px-2 py-0.5 rounded-md"
          >
            {SOURCE_LABEL[p.sourcingType] ?? p.sourcingType}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        )}
      </TableCell>

      {/* Date added */}
      <TableCell className="text-muted-foreground text-xs">
        {dateAdded}
      </TableCell>

      {/* Price checked (ask 42) */}
      <TableCell>
        <PriceAgeBadge checkedAt={p.priceCheckedAt} />
      </TableCell>

      {/* Status */}
      <TableCell>
        <Badge
          variant={p.isActive ? "success" : "muted"}
          className="text-xs px-2.5 py-1 rounded-full"
        >
          {p.isActive ? "Active" : "Inactive"}
        </Badge>
      </TableCell>

      {/* Actions */}
      <TableCell className="text-right pr-6">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-md border border-transparent hover:border-border"
            >
              <AppIcon icon="solar:menu-dots-bold" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild>
              <Link href={detailHref}>
                <AppIcon icon="solar:eye-linear" className="size-4 mr-2" />
                View Details
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={editHref}>
                <AppIcon icon="solar:pen-2-linear" className="size-4 mr-2" />
                Edit Product
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onConfirmPrice(p)}>
              <AppIcon icon="solar:check-circle-linear" className="size-4 mr-2" />
              Price still correct
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onToggleStatus(p)}>
              {p.isActive ? (
                <>
                  <AppIcon
                    icon="solar:forbidden-circle-linear"
                    className="size-4 mr-2"
                  />
                  Deactivate
                </>
              ) : (
                <>
                  <AppIcon
                    icon="solar:check-circle-linear"
                    className="size-4 mr-2 text-success-ink"
                  />
                  Activate
                </>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onDelete(p)}
              className="text-destructive-ink focus:text-destructive-ink focus:bg-destructive/10 font-medium"
            >
              <AppIcon icon="solar:trash-bin-trash-linear" className="size-4 mr-2" />
              Delete permanently
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
