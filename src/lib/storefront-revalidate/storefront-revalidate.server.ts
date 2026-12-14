import { NextResponse } from "next/server";
import { serverEnv } from "@/config/env";
import { requireStaff } from "@/lib/auth/require-staff";

/**
 * Ask the storefront to drop its cached copy of something staff just changed.
 *
 * `POST /api/admin/storefront-revalidate` with `{ scope: "categories" }` →
 * `{ revalidated: true }`, or `{ revalidated: false, reason }`.
 *
 * **Why.** The storefront caches its category reads for an hour
 * (`cacheLife("hours")`). Without this, a new category image or a moved
 * subcategory stayed invisible on the store for up to an hour after the save,
 * and staff took it for a broken link.
 *
 * **Why a hop through this server.** The storefront's route needs a shared
 * secret, and a secret cannot ride in the browser. This route checks that the
 * caller is signed-in staff, then adds the secret server to server.
 *
 * **Why scopes, not tags.** The browser names what changed; this file decides
 * which storefront cache tags that means, so a cache tag never leaves the
 * server side.
 */

const SCOPE_TAGS = {
  categories: ["categories"],
} as const satisfies Record<string, readonly string[]>;

export type StorefrontRevalidateScope = keyof typeof SCOPE_TAGS;

export type StorefrontRevalidateResult =
  | { revalidated: true }
  | {
      revalidated: false;
      reason: "not-configured" | "storefront-error" | "unreachable";
    };

const TIMEOUT_MS = 5000;

function isScope(value: unknown): value is StorefrontRevalidateScope {
  return typeof value === "string" && Object.hasOwn(SCOPE_TAGS, value);
}

export async function handleStorefrontRevalidate(
  req: Request,
): Promise<NextResponse> {
  const denied = await requireStaff();
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const scope =
    typeof body === "object" && body !== null && "scope" in body
      ? (body as { scope: unknown }).scope
      : undefined;
  if (!isScope(scope)) {
    return NextResponse.json({ error: "Unknown scope" }, { status: 400 });
  }

  const env = serverEnv();
  const origin = env.storefrontUrl?.replace(/\/+$/, "");
  const secret = env.storefrontRevalidateSecret;
  if (!origin || !secret) {
    return NextResponse.json<StorefrontRevalidateResult>({
      revalidated: false,
      reason: "not-configured",
    });
  }

  try {
    const res = await fetch(`${origin}/api/revalidate`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-revalidate-secret": secret,
      },
      body: JSON.stringify({ tags: SCOPE_TAGS[scope] }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Storefront revalidate answered ${res.status}`);
      return NextResponse.json<StorefrontRevalidateResult>(
        { revalidated: false, reason: "storefront-error" },
        { status: 502 },
      );
    }
    return NextResponse.json<StorefrontRevalidateResult>({ revalidated: true });
  } catch {
    return NextResponse.json<StorefrontRevalidateResult>(
      { revalidated: false, reason: "unreachable" },
      { status: 502 },
    );
  }
}
