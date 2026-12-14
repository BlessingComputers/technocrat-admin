import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("react-hot-toast", () => ({ toast }));

import { refreshStorefront, STALE_STORE_NOTICE } from "./storefront-revalidate.client";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("refreshStorefront", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    toast.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("posts the scope to the admin route and stays quiet on success", async () => {
    fetchMock.mockResolvedValue(json({ revalidated: true }));
    await refreshStorefront("categories");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/storefront-revalidate");
    expect(JSON.parse(init.body as string)).toEqual({ scope: "categories" });
    expect(toast).not.toHaveBeenCalled();
  });

  it("stays quiet when the refresh is not configured", async () => {
    fetchMock.mockResolvedValue(json({ revalidated: false, reason: "not-configured" }));
    await refreshStorefront("categories");
    expect(toast).not.toHaveBeenCalled();
  });

  it("tells staff when the store did not refresh", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ revalidated: false, reason: "storefront-error" }, 502),
    );
    await refreshStorefront("categories");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await refreshStorefront("categories");
    fetchMock.mockResolvedValueOnce(json({ error: "Unauthorized" }, 401));
    await refreshStorefront("categories");

    expect(toast).toHaveBeenCalledTimes(3);
    expect(toast).toHaveBeenCalledWith(STALE_STORE_NOTICE, expect.anything());
  });
});
