import { ApiError } from "@/lib/api/error";
import type { AttachPartResult, PartsByCategory } from "../types/parts";

/**
 * True when the product's parts list already holds this part, by link or by
 * `ownerSku`. A link to such a product is an upsert that resets the link's
 * `compatNote` and `sortOrder`, so the part page skips it.
 */
export function isPartOnProduct(
  groups: PartsByCategory | null | undefined,
  partUuid: string,
): boolean {
  return Object.values(groups ?? {}).some((links) =>
    links.some((link) => link.part.id === partUuid),
  );
}

/**
 * The backend's answer for a route it does not have: 404 with "Route not
 * found" and no `code`. A missing part is 404 `PART_NOT_FOUND`, so the two
 * stay apart.
 */
export function isRouteMissing(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 404) return false;
  const data = err.data as { code?: string; message?: string } | null;
  return !data?.code && /route not found/i.test(data?.message ?? err.message);
}

const products = (n: number) => `${n} product${n === 1 ? "" : "s"}`;

/** The toast text for one attach run. `kind` picks the toast style. */
export function attachSummary(result: AttachPartResult): {
  kind: "success" | "error";
  message: string;
} {
  const { attached, skipped, failed } = result;
  const parts: string[] = [];
  if (attached.length > 0) parts.push(`Attached to ${products(attached.length)}`);
  if (skipped.length > 0) {
    parts.push(
      `Skipped ${products(skipped.length)} that already had this part`,
    );
  }
  if (failed.length > 0) parts.push(`${products(failed.length)} failed`);
  return {
    kind: failed.length > 0 ? "error" : "success",
    message: `${parts.join(". ")}.`,
  };
}
