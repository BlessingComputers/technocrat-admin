// Types for the dollar pricing (FX) slice, ask 45.
//
// Hand-written: the spec types every /pricing/fx response as `content?: never`.
// Shapes come from the backend's `fx.service.ts` (Blessing dev 9978f21). Prisma
// Decimal columns arrive as strings, so rate fields are `number | string`.

/** Which new items a standing link starts linked. */
export type FxAppliesTo = "ALL" | "PRODUCTS" | "PARTS";

export interface FxNamedRef {
  id: string;
  /** Null when the category or brand was deleted after the link was saved. */
  name: string | null;
  slug: string | null;
}

/** `GET /pricing/fx/standing-links` row. */
export interface FxStandingLink {
  id: string;
  appliesTo: FxAppliesTo;
  categories: FxNamedRef[];
  brands: FxNamedRef[];
  createdByStaffId: string | null;
  createdAt: string;
}

/** `POST /pricing/fx/link` body, scope form only (no per-item ids here). */
export interface FxLinkInput {
  categoryIds?: string[];
  brandIds?: string[];
  linked: boolean;
  /** Also save the scope, so items created later in it start linked. */
  standing?: boolean;
  appliesTo?: FxAppliesTo;
}

/** `POST /pricing/fx/link` response: how many items changed state. */
export interface FxLinkResult {
  products: number;
  parts: number;
  linked: boolean;
  standingLink: { id: string } | null;
}

export type FxLogStatus =
  | "QUEUED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "APPLYING"
  | "APPLIED"
  | "APPLIED_SCOPED"
  | "INITIALIZED"
  | "SKIPPED"
  | "HELD"
  | "REJECTED"
  | "SUPERSEDED"
  | "FAILED"
  | "RECORDED"
  | (string & {});

/** The loose JSON the backend keeps per decision. Only the keys we show. */
export interface FxLogSummary {
  trigger?: string;
  reason?: string;
  /** `RECORDED` only: what the rules would have done with auto-update on. */
  wouldDo?: string;
  officialRate?: number;
  gapPercent?: number;
  [key: string]: unknown;
}

/** `GET /pricing/fx/history` row. */
export interface FxLog {
  id: string;
  triggeredByStaffId: string | null;
  rateUsdNgn: number | string;
  previousRateUsdNgn: number | string | null;
  rateChangePercent: number | string | null;
  productsAffected: number;
  variantsUpdated: number;
  summary: FxLogSummary | null;
  status: FxLogStatus;
  errorMessage: string | null;
  triggeredAt: string;
}

export interface FxHistoryPage {
  data: FxLog[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface FxTaxonomyOption {
  id: string;
  name: string;
}

/** `GET /products/categories` node: roots carry their `children`. */
export interface FxCategoryNode extends FxTaxonomyOption {
  children?: FxCategoryNode[];
}

/** Linked vs all active items, for one catalogue. */
export interface FxCoverageCount {
  linked: number;
  total: number;
}

export interface FxCoverage {
  products: FxCoverageCount;
  parts: FxCoverageCount;
}

// ── Rate and controls ────────────────────────────────────────────────────────
// `GET /pricing/fx` and the super-admin actions. Shapes from the backend's
// `fx.service.ts` on `main` (Blessing b29fd24, Technocrat 36b2552: the same).

/** A Prisma Decimal: a string on the wire, a number in tests. */
export type FxDecimal = number | string;

export type FxRounding = "NONE" | "NEAREST_TEN" | "NEAREST_HUNDRED" | "NEAREST_THOUSAND";

/** The one `fx_settings` row. */
export interface FxSettings {
  autoUpdateEnabled: boolean;
  /** When false, a falling rate never lowers prices. */
  allowDecrease: boolean;
  /** Added on top of the official rate: 5 = official + 5%. */
  gapPercent: FxDecimal;
  minChangePercent: FxDecimal;
  approvalThresholdPercent: FxDecimal;
  maxSourceGapPercent: FxDecimal;
  roundingStrategy: FxRounding;
  /** The pricing rate prices follow now (official + gap). Null until set up. */
  appliedRate: FxDecimal | null;
  /** Null after a rollback (backend bug, see issue #387). */
  appliedOfficialRate: FxDecimal | null;
  appliedAt: string | null;
  lastFetchedAt: string | null;
  lastFetchError: string | null;
  updatedAt: string;
}

/** `PATCH /pricing/fx/settings` body: only the fields that change. */
export type FxSettingsInput = Partial<{
  autoUpdateEnabled: boolean;
  allowDecrease: boolean;
  gapPercent: number;
  minChangePercent: number;
  approvalThresholdPercent: number;
  maxSourceGapPercent: number;
  roundingStrategy: FxRounding;
}>;

/** One fetched rate. One check saves one row per source, same `fetchedAt`. */
export interface FxRateRow {
  id: string;
  rateUsdNgn: FxDecimal;
  /** `miden`, `openexchangerates`, `exchangerate-api`, or `manual`. */
  source: string;
  fetchedAt: string;
}

/** `official` or `miden`: the source a server prices from (`FX_RATE_SOURCE`). */
export type FxRateSourceMode = "official" | "miden";

/** The worker's last scheduled check. `rateSource` is null for an old held check. */
export interface FxScheduledCheck {
  rateSource: FxRateSourceMode | null;
  at: string;
}

/** `GET /pricing/fx`. */
export interface FxStatus {
  settings: FxSettings;
  /** Cron patterns. `extraPattern` is a fourth daily check, or null. */
  schedule: { pattern: string; tz: string; extraPattern: string | null };
  sources: {
    openExchangeRates: boolean;
    exchangeRateApi: boolean;
    /** FX_RATE_SOURCE=miden on the API server: prices follow Miden's sell rate. */
    miden: boolean;
    midenMaxGapPercent: number;
    /**
     * The source the worker's last scheduled check used. Optional: backends
     * before cc4a4b1 (#387) do not send it. Null before the first check.
     */
    scheduledCheck?: FxScheduledCheck | null;
    /** True when the worker's scheduled check used another source than the API. */
    sourceMismatch?: boolean;
    /** The backend's own warning text when `sourceMismatch` is true. */
    warning?: string | null;
  };
  /** The newest 4 rows, newest first. */
  latestRates: FxRateRow[];
  pendingApproval: FxLog | null;
  /** The newest APPLIED or INITIALIZED run. */
  lastApplied: FxLog | null;
}

/** One of the biggest price moves in a preview. */
export interface FxMover {
  id: string;
  name: string;
  sku: string;
  oldPrice: number;
  newPrice: number;
  changePercent: number;
}

/** `POST /pricing/fx/preview`. Writes nothing. */
export interface FxPreview {
  officialRate: number;
  gapPercent: number;
  /** The pricing rate: official + gap. */
  rate: number;
  appliedRate: number | null;
  changePercent: number | null;
  /** What a scheduled check would do with this rate. */
  scheduledAction: "INITIALIZE" | "SKIP" | "HOLD_FOR_APPROVAL" | "APPLY" | (string & {});
  /** No rate yet: items get their dollar prices and no price moves. */
  firstSetUp: boolean;
  products: { linked: number; unlinked: number; variantsChanged: number; topMovers: FxMover[] };
  parts: { linked: number; unlinked: number; partsChanged: number; topMovers: FxMover[] };
}
