import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const { requireStaff, env } = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  env: {
    storefrontUrl: "https://store.test/" as string | undefined,
    storefrontRevalidateSecret: "s3cret" as string | undefined,
  },
}));
vi.mock("@/lib/auth/require-staff", () => ({ requireStaff }));
vi.mock("@/config/env", () => ({ serverEnv: () => env }));

import { handleStorefrontRevalidate } from "./storefront-revalidate.server";

const fetchMock = vi.fn();

function call(body: unknown) {
  return handleStorefrontRevalidate(
    new Request("http://admin.test/api/admin/storefront-revalidate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("handleStorefrontRevalidate", () => {
  beforeEach(() => {
    requireStaff.mockResolvedValue(null);
    env.storefrontUrl = "https://store.test/";
    env.storefrontRevalidateSecret = "s3cret";
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the category tag and the secret to the storefront", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await call({ scope: "categories" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revalidated: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://store.test/api/revalidate");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-revalidate-secret"]).toBe("s3cret");
    expect(JSON.parse(init.body as string)).toEqual({ tags: ["categories"] });
  });

  it("stops a caller who is not staff", async () => {
    requireStaff.mockResolvedValue(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    );
    const res = await call({ scope: "categories" });
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an unknown scope or bad JSON", async () => {
    expect((await call({ scope: "storefront-products" })).status).toBe(400);
    expect((await call({ scope: "toString" })).status).toBe(400);
    expect((await call("nope")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says not-configured when the URL or secret is missing", async () => {
    env.storefrontRevalidateSecret = undefined;
    const res = await call({ scope: "categories" });
    expect(await res.json()).toEqual({ revalidated: false, reason: "not-configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a storefront error and an unreachable storefront", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const bad = await call({ scope: "categories" });
    expect(bad.status).toBe(502);
    expect(await bad.json()).toEqual({ revalidated: false, reason: "storefront-error" });

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const down = await call({ scope: "categories" });
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ revalidated: false, reason: "unreachable" });
  });
});
