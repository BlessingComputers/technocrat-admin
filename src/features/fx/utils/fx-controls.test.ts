import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/error";

import type { FxLog, FxPreview, FxRateRow, FxSettings } from "../types/fx";
import {
  EMPTY_SELECTION,
  addPicked,
  buildSettingsPatch,
  checkRateSource,
  decideErrorMessage,
  isBusyStatus,
  latestFetch,
  parseOfficialRate,
  previewMovers,
  rateSourceMismatch,
  rollbackTarget,
  scheduleLabel,
  scopedKey,
  selectionToScope,
  settingsToForm,
  suggestedOfficialRate,
} from "./fx-controls";

const SETTINGS: FxSettings = {
  autoUpdateEnabled: false,
  allowDecrease: true,
  gapPercent: "0",
  minChangePercent: "1",
  approvalThresholdPercent: "8",
  maxSourceGapPercent: "2",
  roundingStrategy: "NEAREST_HUNDRED",
  appliedRate: "1400",
  appliedOfficialRate: null,
  appliedAt: "2026-12-17T14:59:19.004Z",
  lastFetchedAt: "2026-12-17T15:00:01.600Z",
  lastFetchError: null,
  updatedAt: "2026-12-17T15:00:06.084Z",
};

const row = (source: string, rate: string, fetchedAt: string): FxRateRow => ({
  id: `${source}-${fetchedAt}`,
  rateUsdNgn: rate,
  source,
  fetchedAt,
});

// The live Koyeb shape on 2026-12-17: three sources share the newest time.
const RATES = [
  row("miden", "1486.79", "2026-12-17T15:00:05.397Z"),
  row("openexchangerates", "1380.55", "2026-12-17T15:00:05.397Z"),
  row("exchangerate-api", "1384.67", "2026-12-17T15:00:05.397Z"),
  row("openexchangerates", "1375.55", "2026-12-17T14:57:11.864Z"),
];

function log(patch: Partial<FxLog>): FxLog {
  return {
    id: "l1",
    triggeredByStaffId: null,
    rateUsdNgn: "1400",
    previousRateUsdNgn: "1500",
    rateChangePercent: "-6.67",
    productsAffected: 1,
    variantsUpdated: 1,
    summary: null,
    status: "APPLIED",
    errorMessage: null,
    triggeredAt: "2026-12-17T15:00:00.000Z",
    ...patch,
  };
}

describe("fx-controls: the rate card", () => {
  it("groups the newest check's rows", () => {
    const fetch = latestFetch(RATES);
    expect(fetch?.fetchedAt).toBe("2026-12-17T15:00:05.397Z");
    expect(fetch?.rows.map((r) => r.source)).toEqual(["miden", "openexchangerates", "exchangerate-api"]);
    expect(latestFetch([])).toBeNull();
  });

  it("suggests the rate the check would use", () => {
    const off = { openExchangeRates: true, exchangeRateApi: true, miden: false, midenMaxGapPercent: 10 };
    expect(suggestedOfficialRate({ latestRates: RATES, sources: off })).toBe(1380.55);
    expect(suggestedOfficialRate({ latestRates: RATES, sources: { ...off, miden: true } })).toBe(1486.79);
    expect(suggestedOfficialRate({ latestRates: [], sources: off })).toBeNull();
  });

  it("follows the worker's source, and flags a mismatch with the API", () => {
    const at = "2026-12-17T15:00:00.000Z";
    const old = { openExchangeRates: true, exchangeRateApi: true, miden: false, midenMaxGapPercent: 10 };
    // A backend before #387: no scheduledCheck, so the API's setting decides.
    expect(checkRateSource(old)).toBe("official");
    expect(rateSourceMismatch(old)).toBeNull();

    const same = { ...old, scheduledCheck: { rateSource: "official" as const, at }, sourceMismatch: false };
    expect(rateSourceMismatch(same)).toBeNull();

    // Koyeb, 2026-12-17: the worker checks Miden, the API reads official.
    const split = { ...old, scheduledCheck: { rateSource: "miden" as const, at }, sourceMismatch: true };
    expect(checkRateSource(split)).toBe("miden");
    expect(rateSourceMismatch(split)).toEqual({ checks: "miden", server: "official" });
    expect(suggestedOfficialRate({ latestRates: RATES, sources: split })).toBeNull();

    // An old held check has no known source: never a false alarm.
    const unknown = { ...old, scheduledCheck: { rateSource: null, at }, sourceMismatch: false };
    expect(checkRateSource(unknown)).toBe("official");
    expect(rateSourceMismatch(unknown)).toBeNull();
  });

  it("reads the schedule in plain times, and falls back to the cron text", () => {
    expect(
      scheduleLabel({ pattern: "0 8,12,16 * * *", tz: "Africa/Lagos", extraPattern: "30 21 * * *" }),
    ).toBe("08:00, 12:00, 16:00 and 21:30, Lagos time");
    expect(scheduleLabel({ pattern: "0 9 * * *", tz: "Africa/Lagos", extraPattern: null })).toBe(
      "09:00, Lagos time",
    );
    expect(scheduleLabel({ pattern: "*/15 * * * 1-5", tz: "UTC", extraPattern: null })).toBe(
      "*/15 * * * 1-5 (UTC)",
    );
  });

  it("knows which runs are still working", () => {
    expect(isBusyStatus("QUEUED")).toBe(true);
    expect(isBusyStatus("APPLYING")).toBe(true);
    expect(isBusyStatus("APPLIED")).toBe(false);
  });
});

describe("fx-controls: set the rate", () => {
  it("reads a typed rate and refuses one out of range", () => {
    expect(parseOfficialRate("1,450.5")).toEqual({ ok: true, value: 1450.5 });
    expect(parseOfficialRate("₦ 1450")).toEqual({ ok: true, value: 1450 });
    expect(parseOfficialRate("")).toMatchObject({ ok: false });
    expect(parseOfficialRate("abc")).toMatchObject({ ok: false });
    expect(parseOfficialRate("99")).toMatchObject({ ok: false });
    expect(parseOfficialRate("100001")).toMatchObject({ ok: false });
  });

  it("undoes only an applied change with a previous rate", () => {
    expect(rollbackTarget(log({}))).toBe(1500);
    expect(rollbackTarget(log({ status: "INITIALIZED", previousRateUsdNgn: null }))).toBeNull();
    expect(rollbackTarget(null)).toBeNull();
  });

  it("puts the biggest moves first, products and parts together", () => {
    const mover = (id: string, changePercent: number) => ({
      id,
      name: id,
      sku: id,
      oldPrice: 100,
      newPrice: 100 + changePercent,
      changePercent,
    });
    const preview = {
      products: { linked: 2, unlinked: 0, variantsChanged: 2, topMovers: [mover("a", 2), mover("b", -9)] },
      parts: { linked: 1, unlinked: 0, partsChanged: 1, topMovers: [mover("c", 5)] },
    } as FxPreview;
    expect(previewMovers(preview).map((m) => [m.id, m.kind])).toEqual([
      ["b", "Product"],
      ["c", "Part"],
      ["a", "Product"],
    ]);
    expect(previewMovers(preview, 1)).toHaveLength(1);
  });
});

describe("fx-controls: settings", () => {
  it("sends nothing when nothing changed", () => {
    expect(buildSettingsPatch(SETTINGS, settingsToForm(SETTINGS))).toEqual({ ok: true, patch: {} });
  });

  it("sends only the changed fields, as numbers", () => {
    const form = { ...settingsToForm(SETTINGS), autoUpdateEnabled: true, gapPercent: "2.5" };
    expect(buildSettingsPatch(SETTINGS, form)).toEqual({
      ok: true,
      patch: { autoUpdateEnabled: true, gapPercent: 2.5 },
    });
  });

  it("checks the limits and the approval rule", () => {
    const form = {
      ...settingsToForm(SETTINGS),
      gapPercent: "",
      maxSourceGapPercent: "25",
      minChangePercent: "9",
    };
    expect(buildSettingsPatch(SETTINGS, form)).toEqual({
      ok: false,
      errors: {
        gapPercent: "Enter a number",
        maxSourceGapPercent: "Use a value from 0.1% to 20%",
        approvalThresholdPercent: "Must be higher than the minimum change",
      },
    });
  });
});

describe("decideErrorMessage", () => {
  const bad = (status: string) =>
    new ApiError(
      `Only a change waiting for approval can be approved (this one is ${status}).`,
      400,
      { message: `Only a change waiting for approval can be approved (this one is ${status}).` },
    );

  it("names what happened to the run", () => {
    expect(decideErrorMessage(bad("REJECTED"))).toBe("This change was already rejected.");
    expect(decideErrorMessage(bad("APPROVED"))).toBe("This change was already approved.");
    expect(decideErrorMessage(bad("APPLIED"))).toBe("This change was already approved.");
    expect(decideErrorMessage(bad("SUPERSEDED"))).toBe(
      "A newer rate check replaced this change.",
    );
  });

  it("falls back for a 400 with another status or no status", () => {
    expect(decideErrorMessage(bad("FAILED"))).toBe("Someone already decided on this change.");
    expect(decideErrorMessage(new ApiError("Bad request", 400, null))).toBe(
      "Someone already decided on this change.",
    );
  });

  it("leaves other errors to the caller", () => {
    expect(decideErrorMessage(new ApiError("Server error", 500, null))).toBeNull();
    expect(decideErrorMessage(new ApiError("Not found", 404, null))).toBeNull();
    expect(decideErrorMessage(new Error("network"))).toBeNull();
  });
});

describe("selectionToScope", () => {
  it("is null when nothing is picked", () => {
    expect(selectionToScope(EMPTY_SELECTION)).toBeNull();
  });

  it("sends picked items as ids and leaves out appliesTo", () => {
    expect(
      selectionToScope({
        ...EMPTY_SELECTION,
        appliesTo: "PARTS",
        products: [{ id: "p1", name: "ThinkPad" }],
        parts: [{ id: "x1", name: "Charger" }],
      }),
    ).toEqual({ productIds: ["p1"], partIds: ["x1"] });
  });

  it("sends appliesTo only with a category or brand, and never ALL", () => {
    expect(selectionToScope({ ...EMPTY_SELECTION, categoryId: "c1", appliesTo: "PRODUCTS" })).toEqual({
      categoryIds: ["c1"],
      appliesTo: "PRODUCTS",
    });
    expect(selectionToScope({ ...EMPTY_SELECTION, brandId: "b1" })).toEqual({ brandIds: ["b1"] });
  });
});

describe("scopedKey", () => {
  it("ignores the order of picked items", () => {
    expect(scopedKey(1500, { productIds: ["a", "b"] })).toBe(scopedKey(1500, { productIds: ["b", "a"] }));
  });

  it("changes with the rate or the selection", () => {
    const base = scopedKey(1500, { categoryIds: ["c1"] });
    expect(scopedKey(1501, { categoryIds: ["c1"] })).not.toBe(base);
    expect(scopedKey(1500, { categoryIds: ["c1"], appliesTo: "PARTS" })).not.toBe(base);
    expect(scopedKey(1500, { brandIds: ["c1"] })).not.toBe(base);
  });
});

describe("addPicked", () => {
  it("adds an item once", () => {
    const one = addPicked([], { id: "p1", name: "ThinkPad" });
    expect(addPicked(one, { id: "p1", name: "ThinkPad" })).toHaveLength(1);
    expect(addPicked(one, { id: "p2", name: "EliteBook" })).toHaveLength(2);
  });
});
