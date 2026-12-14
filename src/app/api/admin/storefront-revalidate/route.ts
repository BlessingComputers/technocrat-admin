import { handleStorefrontRevalidate } from "@/lib/storefront-revalidate/storefront-revalidate.server";

/**
 * Drop the storefront's cached categories after a save. See
 * `lib/storefront-revalidate/storefront-revalidate.server.ts`.
 *
 * IMPORTANT: static path on purpose. A `[param]` segment here would be
 * swallowed by the catch-all `/api/*` backend rewrite (afterFiles ordering).
 */

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleStorefrontRevalidate(req);
}
