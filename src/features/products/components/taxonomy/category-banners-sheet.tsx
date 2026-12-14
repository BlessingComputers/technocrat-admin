"use client";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { ProductCategory } from "../../types/products";
import { CategoryBannersSection } from "./category-banners-section";

/**
 * The banner gallery of one category, in a side sheet. The tree has no
 * "selected" row any more, so the gallery opens from the row menu.
 */
export function CategoryBannersSheet({
  category,
  onClose,
}: {
  category: ProductCategory | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={!!category}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{category?.name} banners</SheetTitle>
          <SheetDescription>
            The large images at the top of this category&apos;s store page.
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {category && (
            <CategoryBannersSection
              // Remounts per category, which clears the upload queue (see the
              // section's docblock).
              key={category.id}
              categoryId={category.id}
              categoryName={category.name}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
