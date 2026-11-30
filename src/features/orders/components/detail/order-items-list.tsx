"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { AppIcon } from "@/components/shared/app-icon";
import { formatPrice } from "@/lib/utils/format";
import type { OrderItem } from "../../types/orders";
import { MetaLabel, metaLabelVariants } from "@/components/shared/meta-label";
import { cn } from "@/lib/utils/cn";
import { CatalogItemPreview } from "@/components/shared/catalog-item-sheet";
import type { CatalogItemRef } from "@/types/catalog-item";

const PREVIEW_ID = "order-item-preview";

interface OrderItemsListProps {
  items: OrderItem[];
}

/**
 * Line items for an order — shared by both the manual and gateway views. A
 * product name opens a preview card under this one, so staff can check the
 * product without leaving the order.
 */
export function OrderItemsList({ items }: OrderItemsListProps) {
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const [preview, setPreview] = useState<CatalogItemRef | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // The list can be long: bring the preview into view when it opens.
  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView({ block: "nearest" });
  }, [preview]);

  const togglePreview = (item: OrderItem) =>
    setPreview((open) =>
      open?.id === item.productId
        ? null
        : {
            type: "product",
            id: item.productId!,
            title: item.productName,
            image: item.imageUrl || null,
          },
    );

  return (
    <>
      <Card className="p-8 sm:p-10">
        <div className="flex items-center justify-between mb-8">
          <h3 className="text-xl font-semibold text-foreground flex items-center gap-3">
            <AppIcon icon="solar:box-linear" className="w-6 h-6 text-primary-ink" />
            Items
          </h3>
          <MetaLabel className="tabular-nums">
            {itemCount} unit{itemCount === 1 ? "" : "s"} · {items.length} line
            {items.length === 1 ? "" : "s"}
          </MetaLabel>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-border">
                <th className={cn(metaLabelVariants(), "pb-4")}>
                  Product
                </th>
                <th className={cn(metaLabelVariants(), "pb-4")}>
                  SKU
                </th>
                <th className={cn(metaLabelVariants(), "pb-4 text-center")}>
                  Qty
                </th>
                <th className={cn(metaLabelVariants(), "pb-4 text-right")}>
                  Unit Price
                </th>
                <th className={cn(metaLabelVariants(), "pb-4 text-right")}>
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-5 pr-4">
                    {item.productId ? (
                      <button
                        type="button"
                        onClick={() => togglePreview(item)}
                        aria-expanded={preview?.id === item.productId}
                        aria-controls={PREVIEW_ID}
                        className="rounded-sm text-left font-semibold text-foreground text-sm underline decoration-border underline-offset-4 hover:text-primary-ink hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.productName}
                      </button>
                    ) : (
                      <p className="font-semibold text-foreground text-sm">
                        {item.productName}
                      </p>
                    )}
                    {item.variantName && (
                      <p className="text-xs text-muted-foreground font-medium">
                        {item.variantName}
                      </p>
                    )}
                  </td>
                  <td className="py-5 font-mono text-xs text-muted-foreground">
                    {item.sku || "—"}
                  </td>
                  <td className="py-5 text-center font-semibold text-foreground tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="py-5 text-right font-semibold text-muted-foreground tabular-nums">
                    {formatPrice(item.unitPrice)}
                  </td>
                  <td className="py-5 text-right font-semibold text-foreground tabular-nums">
                    {formatPrice(item.totalPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {preview && (
        <Card ref={previewRef} className="p-8 sm:p-10">
          <CatalogItemPreview
            key={preview.id}
            id={PREVIEW_ID}
            item={preview}
            onClose={() => setPreview(null)}
          />
        </Card>
      )}
    </>
  );
}
