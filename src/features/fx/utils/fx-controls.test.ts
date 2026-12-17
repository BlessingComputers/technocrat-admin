import { describe, expect, it } from "vitest";

import type { FxLog, FxPreview, FxRateRow, FxSettings } from "../types/fx";
import {
  buildSettingsPatch,
  isBusyStatus,
  latestFetch,
  parseOfficialRate,
  previewMovers,
  rollbackTarget,
  scheduleLabel,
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
