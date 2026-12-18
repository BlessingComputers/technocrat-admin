import type {
  FxAppliesTo,
  FxLog,
  FxLogStatus,
  FxMover,
  FxPreview,
  FxRateRow,
  FxRateSourceMode,
  FxRounding,
  FxScope,
  FxSettings,
  FxSettingsInput,
  FxStatus,
  FxTaxonomyOption,
} from "../types/fx";
import { ApiError } from "@/lib/api/error";

import { toNum } from "./fx-format";

// Pure helpers for the rate and controls part of `/pricing/fx`.

export const SOURCE_LABELS: Record<string, string> = {
  miden: "Miden",
  openexchangerates: "Open Exchange Rates",
  "exchangerate-api": "ExchangeRate-API",
  manual: "Typed by hand",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

export const ROUNDING_LABELS: Record<FxRounding, string> = {
  NONE: "No rounding",
  NEAREST_TEN: "Nearest ₦10",
  NEAREST_HUNDRED: "Nearest ₦100",
  NEAREST_THOUSAND: "Nearest ₦1,000",
};

/** A queued, approved or applying run: the page checks again until it ends. */
const BUSY: ReadonlySet<FxLogStatus> = new Set(["QUEUED", "APPROVED", "APPLYING"]);

export function isBusyStatus(status: FxLogStatus): boolean {
  return BUSY.has(status);
}

/**
 * Approve and reject answer 400 when the run no longer waits for approval:
 * another tab decided first, or a newer check replaced it. The backend names
 * the status in its message ("... (this one is REJECTED)"). Null for any
 * other error, so the caller shows the usual text.
 */
export function decideErrorMessage(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null;
  const data = error.data as { message?: unknown } | null;
  const text = typeof data?.message === "string" ? data.message : error.message;
  const status = /this one is ([A-Z_]+)/.exec(text)?.[1];
  if (status === "REJECTED") return "This change was already rejected.";
  if (status === "SUPERSEDED") return "A newer rate check replaced this change.";
  if (status && ["APPROVED", "APPLYING", "APPLIED"].includes(status)) {
    return "This change was already approved.";
  }
  return "Someone already decided on this change.";
}

/**
 * The rows of the newest check. One check saves one row per source with the
 * same `fetchedAt`, so the newest time picks the whole check.
 */
export function latestFetch(rows: readonly FxRateRow[]): { fetchedAt: string; rows: FxRateRow[] } | null {
  if (rows.length === 0) return null;
  const newest = rows.reduce((a, b) => (b.fetchedAt > a.fetchedAt ? b : a)).fetchedAt;
  return { fetchedAt: newest, rows: rows.filter((r) => r.fetchedAt === newest) };
}

export const RATE_SOURCE_LABELS: Record<FxRateSourceMode, string> = {
  miden: "Miden",
  official: "the official rate",
};

/**
 * The source the rate checks price from. The checks run in the worker, so the
 * worker's last scheduled check wins; `sources.miden` is only the API's own
 * setting. Older backends send no `scheduledCheck`, so fall back to it.
 */
export function checkRateSource(sources: FxStatus["sources"]): FxRateSourceMode {
  return sources.scheduledCheck?.rateSource ?? (sources.miden ? "miden" : "official");
}

/**
 * The two sources when the API and the worker read different rates
 * (`FX_RATE_SOURCE` differs, backend #387), else null.
 */
export function rateSourceMismatch(
  sources: FxStatus["sources"],
): { checks: FxRateSourceMode; server: FxRateSourceMode } | null {
  const checks = sources.scheduledCheck?.rateSource;
  const server: FxRateSourceMode = sources.miden ? "miden" : "official";
  if (!sources.sourceMismatch || !checks || checks === server) return null;
  return { checks, server };
}

/**
 * The official rate to start the "Set the rate" form with: the rate the
 * scheduled check would use. In Miden mode that is Miden's sell rate;
 * otherwise Open Exchange Rates, then ExchangeRate-API. Null when the API
 * and the worker read different sources: then no source is safe to suggest.
 */
export function suggestedOfficialRate(status: Pick<FxStatus, "latestRates" | "sources">): number | null {
  if (rateSourceMismatch(status.sources)) return null;
  const fetch = latestFetch(status.latestRates);
  if (!fetch) return null;
  const order = status.sources.miden
    ? ["miden", "openexchangerates", "exchangerate-api"]
    : ["openexchangerates", "exchangerate-api"];
  for (const source of order) {
    const row = fetch.rows.find((r) => r.source === source);
    if (row) return toNum(row.rateUsdNgn);
  }
  return toNum(fetch.rows[0].rateUsdNgn);
}

/** "08:00" from a cron "minute hour" pair, or null if it is not that simple. */
function cronTimes(pattern: string): string[] | null {
  const [minute, hour, dom, month, dow] = pattern.trim().split(/\s+/);
  if (dom !== "*" || month !== "*" || dow !== "*") return null;
  if (!/^\d{1,2}$/.test(minute ?? "") || !/^\d{1,2}(,\d{1,2})*$/.test(hour ?? "")) return null;
  return hour.split(",").map((h) => `${h.padStart(2, "0")}:${minute.padStart(2, "0")}`);
}

/**
 * "08:00, 12:00, 16:00 and 21:30, Lagos time". Falls back to the raw cron
 * patterns when one is not a plain daily list.
 */
export function scheduleLabel(schedule: FxStatus["schedule"]): string {
  const patterns = [schedule.pattern, schedule.extraPattern].filter((p): p is string => !!p);
  const parsed = patterns.map(cronTimes);
  const place = schedule.tz.split("/").pop()?.replace(/_/g, " ") ?? schedule.tz;
  if (parsed.some((t) => t === null)) return `${patterns.join(" and ")} (${schedule.tz})`;
  const times = (parsed as string[][]).flat().sort();
  const list = times.length > 1 ? `${times.slice(0, -1).join(", ")} and ${times.at(-1)}` : times[0];
  return `${list}, ${place} time`;
}

/**
 * The rate "Undo last change" goes back to. The backend undoes the newest
 * APPLIED run that has a previous rate; a set-up run has none.
 */
export function rollbackTarget(lastApplied: FxLog | null): number | null {
  if (!lastApplied || lastApplied.status !== "APPLIED") return null;
  return toNum(lastApplied.previousRateUsdNgn);
}

/** `100`–`100000`, as the backend takes it. */
export function parseOfficialRate(input: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = input.replace(/[,\s₦]/g, "");
  if (!text) return { ok: false, error: "Enter the official rate" };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, error: "Enter a number, for example 1450.50" };
  if (value < 100 || value > 100_000) return { ok: false, error: "The rate must be from ₦100 to ₦100,000" };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

export type FxMoverRow = FxMover & { kind: "Product" | "Part" };

/** The two mover lists a preview or a dry run carries. */
type MoverLists = { products: { topMovers: FxMover[] }; parts: { topMovers: FxMover[] } };

/** Products and parts together, the biggest moves first. */
export function previewMovers(preview: FxPreview | MoverLists, limit = 10): FxMoverRow[] {
  return [
    ...preview.products.topMovers.map((m) => ({ ...m, kind: "Product" as const })),
    ...preview.parts.topMovers.map((m) => ({ ...m, kind: "Part" as const })),
  ]
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, limit);
}

// ── Emergency selection ──────────────────────────────────────────────────────

/** The emergency form's selection, as the staff member picks it. */
export interface FxSelection {
  categoryId: string | null;
  brandId: string | null;
  /** Which items the category and brand cover. */
  appliesTo: FxAppliesTo;
  products: FxTaxonomyOption[];
  parts: FxTaxonomyOption[];
}

export const EMPTY_SELECTION: FxSelection = {
  categoryId: null,
  brandId: null,
  appliesTo: "ALL",
  products: [],
  parts: [],
};

/**
 * The `apply-scoped` selection, or null when nothing is picked (the backend
 * answers 422 then). `appliesTo` only matters with a category or a brand, so
 * it is sent only then.
 */
export function selectionToScope(sel: FxSelection): FxScope | null {
  const area = sel.categoryId != null || sel.brandId != null;
  const scope: FxScope = {
    ...(sel.products.length > 0 && { productIds: sel.products.map((p) => p.id) }),
    ...(sel.parts.length > 0 && { partIds: sel.parts.map((p) => p.id) }),
    ...(sel.categoryId != null && { categoryIds: [sel.categoryId] }),
    ...(sel.brandId != null && { brandIds: [sel.brandId] }),
    ...(area && sel.appliesTo !== "ALL" && { appliesTo: sel.appliesTo }),
  };
  return Object.keys(scope).length > 0 ? scope : null;
}

/**
 * A key for one rate and one selection. A dry run counts only while the form
 * still has the rate and the selection it was asked for; the order of picked
 * items does not matter.
 */
export function scopedKey(officialRate: number, scope: FxScope): string {
  const sorted = (ids?: string[]) => (ids ? [...ids].sort() : []);
  return JSON.stringify([
    officialRate,
    sorted(scope.productIds),
    sorted(scope.partIds),
    sorted(scope.categoryIds),
    sorted(scope.brandIds),
    scope.appliesTo ?? "ALL",
  ]);
}

/** Adds an item once; a second pick of the same item changes nothing. */
export function addPicked(list: readonly FxTaxonomyOption[], item: FxTaxonomyOption): FxTaxonomyOption[] {
  return list.some((i) => i.id === item.id) ? [...list] : [...list, item];
}

/** "₦1,960,000": a selling price, whole Naira. */
export function formatNaira(value: number): string {
  return `₦${Math.round(value).toLocaleString("en-GB")}`;
}

// ── Settings form ────────────────────────────────────────────────────────────

export interface FxSettingsForm {
  autoUpdateEnabled: boolean;
  allowDecrease: boolean;
  gapPercent: string;
  minChangePercent: string;
  approvalThresholdPercent: string;
  maxSourceGapPercent: string;
  roundingStrategy: FxRounding;
}

type PercentField = "gapPercent" | "minChangePercent" | "approvalThresholdPercent" | "maxSourceGapPercent";

/** The backend's limits (`fxSettingsSchema`). */
export const PERCENT_LIMITS: Record<PercentField, { min: number; max: number }> = {
  gapPercent: { min: 0, max: 100 },
  minChangePercent: { min: 0, max: 50 },
  approvalThresholdPercent: { min: 0.5, max: 100 },
  maxSourceGapPercent: { min: 0.1, max: 20 },
};

const PERCENT_FIELDS = Object.keys(PERCENT_LIMITS) as PercentField[];

export function settingsToForm(s: FxSettings): FxSettingsForm {
  const pct = (v: FxSettings[PercentField]) => String(toNum(v) ?? "");
  return {
    autoUpdateEnabled: s.autoUpdateEnabled,
    allowDecrease: s.allowDecrease,
    gapPercent: pct(s.gapPercent),
    minChangePercent: pct(s.minChangePercent),
    approvalThresholdPercent: pct(s.approvalThresholdPercent),
    maxSourceGapPercent: pct(s.maxSourceGapPercent),
    roundingStrategy: s.roundingStrategy,
  };
}

export type FxSettingsErrors = Partial<Record<PercentField, string>>;

/**
 * The PATCH body: only the fields that differ from the saved settings, or the
 * errors to show. Checks the backend's limits and its one cross-field rule:
 * the approval limit must be higher than the minimum change.
 */
export function buildSettingsPatch(
  saved: FxSettings,
  form: FxSettingsForm,
): { ok: true; patch: FxSettingsInput } | { ok: false; errors: FxSettingsErrors } {
  const errors: FxSettingsErrors = {};
  const values = {} as Record<PercentField, number>;
  for (const field of PERCENT_FIELDS) {
    const text = form[field].trim();
    const n = text === "" ? NaN : Number(text);
    const { min, max } = PERCENT_LIMITS[field];
    if (!Number.isFinite(n)) errors[field] = "Enter a number";
    else if (n < min || n > max) errors[field] = `Use a value from ${min}% to ${max}%`;
    else values[field] = n;
  }
  if (
    !errors.minChangePercent &&
    !errors.approvalThresholdPercent &&
    values.approvalThresholdPercent <= values.minChangePercent
  ) {
    errors.approvalThresholdPercent = "Must be higher than the minimum change";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const patch: FxSettingsInput = {};
  if (form.autoUpdateEnabled !== saved.autoUpdateEnabled) patch.autoUpdateEnabled = form.autoUpdateEnabled;
  if (form.allowDecrease !== saved.allowDecrease) patch.allowDecrease = form.allowDecrease;
  if (form.roundingStrategy !== saved.roundingStrategy) patch.roundingStrategy = form.roundingStrategy;
  for (const field of PERCENT_FIELDS) {
    if (values[field] !== toNum(saved[field])) patch[field] = values[field];
  }
  return { ok: true, patch };
}
