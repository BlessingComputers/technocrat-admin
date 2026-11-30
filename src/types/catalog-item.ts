import type { components } from "@/types/api";

// Quick-look sheet types (`components/shared/catalog-item-sheet.tsx`). Shared
// here because the uploader page and the order page both open the sheet, and
// features may not import from each other.

/** GET /products/{id} (staff shape). */
export type CatalogProduct = components["schemas"]["Product"];

/** GET /products/parts/{id}. */
export type CatalogPart = components["schemas"]["PartResponse"];

/** The row a staff member clicked: enough to title the sheet before the fetch lands. */
export interface CatalogItemRef {
  type: "product" | "part";
  /** DB UUID. */
  id: string;
  title: string;
  image: string | null;
}
