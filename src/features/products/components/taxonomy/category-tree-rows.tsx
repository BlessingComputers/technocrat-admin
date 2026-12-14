"use client";

import { Fragment } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AppIcon } from "@/components/shared/app-icon";
import { cn } from "@/lib/utils/cn";
import type { ProductCategory } from "../../types/products";

const formatCount = (n: number) => n.toLocaleString("en-NG");

/** "412 products · 30 parts". Parts show only when there are some. */
export function countLabel(products: number, parts?: number) {
  const productText = `${formatCount(products)} ${products === 1 ? "product" : "products"}`;
  if (!parts) return productText;
  return `${productText} · ${formatCount(parts)} ${parts === 1 ? "part" : "parts"}`;
}

export interface RowMenuItem {
  label: string;
  icon: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Draws a separator above this item. */
  separated?: boolean;
}

/**
 * Row actions behind a "⋯" button that always shows. The old panel showed its
 * pen and bin only on mouse hover, which a phone never sends.
 */
function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 rounded-md text-muted-foreground hover:text-foreground"
          aria-label={`Actions for ${label}`}
        >
          <AppIcon icon="solar:menu-dots-bold" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {items.map((item) => (
          <Fragment key={item.label}>
            {item.separated && <DropdownMenuSeparator />}
            <DropdownMenuItem
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(
                item.destructive && "text-destructive-ink focus:text-destructive-ink",
              )}
            >
              <AppIcon icon={item.icon} className="size-4" />
              {item.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Decorative: the row's name sits beside it. */
function RowThumb({ imageUrl, size }: { imageUrl?: string; size: "md" | "sm" }) {
  return (
    <div
      className={cn(
        "shrink-0 overflow-hidden rounded-lg border border-border bg-muted flex items-center justify-center",
        size === "md" ? "size-9" : "size-7",
      )}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="size-full object-cover" />
      ) : (
        <AppIcon
          icon="solar:folder-linear"
          className={cn("text-muted-foreground", size === "md" ? "size-5" : "size-4")}
        />
      )}
    </div>
  );
}

function HiddenBadge() {
  return (
    <Badge variant="muted" className="shrink-0 text-xs">
      Hidden
    </Badge>
  );
}

interface CategoryTreeRowProps {
  category: ProductCategory;
  subCount: number;
  expanded: boolean;
  /** Search results always show open, so the chevron has nothing to do. */
  canToggle: boolean;
  onToggle: () => void;
  menu: RowMenuItem[];
}

/** A top-level category: chevron, thumbnail, name and slug, counts, menu. */
export function CategoryTreeRow({
  category,
  subCount,
  expanded,
  canToggle,
  onToggle,
  menu,
}: CategoryTreeRowProps) {
  const products = category.subtreeProductCount ?? category.productCount ?? 0;
  const childrenId = `category-children-${category.id}`;

  return (
    <div className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
      <Button
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 rounded-md text-muted-foreground"
        onClick={onToggle}
        disabled={!canToggle || subCount === 0}
        aria-expanded={subCount > 0 ? expanded : undefined}
        aria-controls={subCount > 0 ? childrenId : undefined}
        aria-label={`${expanded ? "Close" : "Open"} ${category.name}`}
      >
        <AppIcon
          icon="solar:alt-arrow-right-linear"
          className={cn(
            "size-4 transition-transform duration-150 motion-reduce:transition-none",
            expanded && subCount > 0 && "rotate-90",
            subCount === 0 && "opacity-0",
          )}
        />
      </Button>
      <RowThumb imageUrl={category.imageUrl} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p
            className={cn(
              "truncate text-sm font-semibold",
              category.isActive ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {category.name}
          </p>
          {!category.isActive && <HiddenBadge />}
        </div>
        <p className="truncate font-mono text-xs text-muted-foreground">
          {category.slug}
        </p>
      </div>
      <div className="hidden shrink-0 text-right sm:block">
        <p className="text-xs font-medium text-foreground tabular-nums">
          {countLabel(products, category.partCount)}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {subCount === 0
            ? "No subcategories"
            : `${subCount} ${subCount === 1 ? "subcategory" : "subcategories"}`}
        </p>
      </div>
      <RowMenu label={category.name} items={menu} />
    </div>
  );
}

interface SubcategoryTreeRowProps {
  sub: ProductCategory;
  /** False while a search filters the list: a drag needs the whole group. */
  draggable: boolean;
  onDragEnd: () => void;
  menu: RowMenuItem[];
}

/**
 * One subcategory, as an item of its parent's `Reorder.Group`. Only the handle
 * starts a drag, so a tap on the row or its menu never moves it. Keyboard and
 * touch users get "Move up" and "Move down" in the menu.
 */
export function SubcategoryTreeRow({
  sub,
  draggable,
  onDragEnd,
  menu,
}: SubcategoryTreeRowProps) {
  const controls = useDragControls();

  return (
    <Reorder.Item
      value={sub.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      className={cn(
        "relative bg-card",
        // Guide tick from the group's vertical line to the row.
        "before:absolute before:left-0 before:top-1/2 before:w-3 before:border-t before:border-border",
      )}
    >
      <div className="flex items-center gap-3 py-2 pl-5 pr-3 sm:pr-4">
        {draggable ? (
          <button
            type="button"
            className="-ml-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
            onPointerDown={(e) => controls.start(e)}
            aria-label={`Drag to reorder ${sub.name}`}
          >
            <AppIcon icon="solar:hamburger-menu-linear" className="size-4" />
          </button>
        ) : (
          <span className="-ml-1 size-6 shrink-0" aria-hidden />
        )}
        <RowThumb imageUrl={sub.imageUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p
              className={cn(
                "truncate text-sm font-medium",
                sub.isActive ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {sub.name}
            </p>
            {!sub.isActive && <HiddenBadge />}
          </div>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {sub.slug}
          </p>
        </div>
        <p className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
          {countLabel(sub.productCount ?? 0, sub.partCount)}
        </p>
        <RowMenu label={sub.name} items={menu} />
      </div>
    </Reorder.Item>
  );
}

/** Last row of a group: adds a subcategory to that category. */
export function AddSubcategoryRow({
  parentName,
  onClick,
}: {
  parentName: string;
  onClick: () => void;
}) {
  return (
    <li className="relative before:absolute before:left-0 before:top-1/2 before:w-3 before:border-t before:border-border">
      <button
        type="button"
        onClick={onClick}
        className="ml-5 my-1 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-primary-ink"
        aria-label={`Add a subcategory to ${parentName}`}
      >
        <AppIcon icon="solar:add-circle-linear" className="size-4" />
        Add subcategory
      </button>
    </li>
  );
}
