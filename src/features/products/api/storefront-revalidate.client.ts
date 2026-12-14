import { toast } from "react-hot-toast";
import type {
  StorefrontRevalidateResult,
  StorefrontRevalidateScope,
} from "@/lib/storefront-revalidate/storefront-revalidate.server";

/** Shown when the save worked but the store kept its cached copy. */
export const STALE_STORE_NOTICE =
  "Saved. The store could not refresh, so it can take up to an hour to show this change.";

/**
 * Tell the storefront that `scope` changed, so its next visitor gets fresh
 * data. Call it after the backend save succeeds; it never throws.
 *
 * Goes to our own route handler rather than through `lib/api`: that client is
 * for the backend API, and this call is for the storefront.
 *
 * A save is never undone because the store did not refresh. Staff get a short
 * notice instead, since the change does show, only late. "not-configured" stays
 * quiet: local dev runs without the secret on purpose.
 */
export async function refreshStorefront(
  scope: StorefrontRevalidateScope,
): Promise<void> {
  let result: StorefrontRevalidateResult | null = null;
  try {
    const res = await fetch("/api/admin/storefront-revalidate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scope }),
    });
    result = (await res.json().catch(() => null)) as StorefrontRevalidateResult | null;
  } catch {
    result = null;
  }

  if (result?.revalidated) return;
  if (result && result.reason === "not-configured") {
    console.warn(
      "Storefront refresh is not configured (STOREFRONT_URL / STOREFRONT_REVALIDATE_SECRET).",
    );
    return;
  }
  toast(STALE_STORE_NOTICE, { duration: 6000 });
}
