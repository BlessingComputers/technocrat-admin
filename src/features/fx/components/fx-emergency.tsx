"use client";

import { useId, useMemo, useState } from "react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AppIcon } from "@/components/shared/app-icon";
import { CountdownConfirmButton } from "@/components/shared/countdown-confirm-button";
import { ItemScopePicker } from "@/components/shared/item-scope-picker";
import { getErrorMessage } from "@/lib/api/error-message";
import { cn } from "@/lib/utils/cn";

import {
  useFxApplyScoped,
  useFxBrands,
  useFxCategories,
  useFxLinkedSearch,
  useFxLiveRate,
  useFxPreviewScoped,
  useFxStatus,
} from "../api/fx.queries";
import type { FxAppliesTo, FxLiveRate, FxScopedDryRun, FxTaxonomyOption } from "../types/fx";
import {
  EMPTY_SELECTION,
  RATE_SOURCE_LABELS,
  addPicked,
  formatNaira,
  parseOfficialRate,
  previewMovers,
  rateSourceMismatch,
  scopedKey,
  selectionToScope,
  sourceLabel,
  type FxSelection,
} from "../utils/fx-controls";
import { APPLIES_TO_LABELS, flattenCategories, formatChange, formatRate } from "../utils/fx-format";

const ANY = "any";

function plural(n: number, noun: string): string {
  return `${n.toLocaleString("en-GB")} ${noun}${n === 1 ? "" : "s"}`;
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-3">
      <AppIcon icon="solar:danger-triangle-linear" className="mt-0.5 size-4 shrink-0 text-warning-ink" />
      <div className="space-y-1 text-sm text-foreground/80">{children}</div>
    </div>
  );
}

function SectionHead({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-ink">
        <AppIcon icon={icon} className="size-5" />
      </div>
      <div className="space-y-0.5">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

// ── Fetch the rate now ───────────────────────────────────────────────────────

function LiveRateResult({ live, onUse }: { live: FxLiveRate; onUse: (rate: number) => void }) {
  const at = new Date(live.fetchedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
      {live.usable && live.officialRate != null ? (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            Official rate{" "}
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {formatRate(live.officialRate)}
            </span>{" "}
            from {sourceLabel(live.source ?? "")}, at {at}
          </p>
          <p className="text-sm text-foreground/80">
            Prices would follow {formatRate(live.pricingRate)} (gap {live.gapPercent}%)
            {live.changePercent != null && (
              <>
                , <span className="tabular-nums">{formatChange(live.changePercent)}</span> from the shop
                rate now, {formatRate(live.appliedRate)}
              </>
            )}
            .
          </p>
        </div>
      ) : (
        <p className="text-sm text-foreground/80">
          <span className="font-medium text-foreground">No usable rate at {at}:</span> {live.reason}. A
          scheduled check would hold too.
        </p>
      )}

      {live.sources.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {live.sources.map((s) => (
            <li key={s.source} className="text-muted-foreground">
              {sourceLabel(s.source)}{" "}
              <span className="font-medium tabular-nums text-foreground">{formatRate(s.rate)}</span>
            </li>
          ))}
        </ul>
      )}
      {live.errors.length > 0 && (
        <p className="text-xs text-muted-foreground">Did not answer: {live.errors.join("; ")}</p>
      )}

      {live.sourceMismatch && (
        <Warning>
          <p className="font-medium text-foreground">This rate may not be the one the checks use.</p>
          <p>
            This server reads {RATE_SOURCE_LABELS[live.rateSource]}, but the scheduled checks use another
            source. Do not apply it until the backend developer sets{" "}
            <code className="text-xs">FX_RATE_SOURCE</code> the same on the API and the worker.
          </p>
        </Warning>
      )}

      {live.usable && live.officialRate != null && !live.sourceMismatch && (
        <Button variant="outline" size="sm" onClick={() => onUse(live.officialRate as number)}>
          <AppIcon icon="solar:arrow-down-linear" className="mr-2 size-4" />
          Use {formatRate(live.officialRate)} for a selection
        </Button>
      )}
    </div>
  );
}

// ── Apply a rate to a selection ──────────────────────────────────────────────

function DryRunResult({ dry }: { dry: FxScopedDryRun }) {
  const movers = previewMovers(dry);
  const linked = dry.products.linked + dry.parts.linked;
  const skipped = dry.products.skippedUnlinked + dry.parts.skippedUnlinked;
  const reanchored = dry.products.reanchored + dry.parts.reanchored;

  return (
    <div className="min-w-0 space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Selection rate{" "}
          <span className="text-lg font-semibold tabular-nums text-foreground">{formatRate(dry.rate)}</span> (
          {formatRate(dry.officialRate)} plus a gap of {dry.gapPercent}%)
        </p>
        <p className="text-sm text-foreground/80">
          <span className="tabular-nums">{formatChange(dry.changePercent)}</span> from the shop rate,{" "}
          {formatRate(dry.appliedRate)}. The rest of the shop stays at that rate.
        </p>
      </div>

      {linked === 0 ? (
        <p className="text-sm text-muted-foreground">
          No linked item is in this selection, so no price changes.
        </p>
      ) : (
        <p className="text-sm text-foreground/80">
          {plural(dry.products.variantsChanged, "product price")} and{" "}
          {plural(dry.parts.partsChanged, "part price")} change. Linked in the selection:{" "}
          {plural(dry.products.linked, "product")} and {plural(dry.parts.linked, "part")}.
        </p>
      )}
      {skipped > 0 && (
        <p className="text-sm text-muted-foreground">
          {plural(skipped, "item")} in the selection {skipped === 1 ? "does" : "do"} not follow the dollar.{" "}
          {skipped === 1 ? "It keeps its" : "They keep their"} price.
        </p>
      )}
      {reanchored > 0 && (
        <p className="text-sm text-muted-foreground">
          {plural(reanchored, "item")} {reanchored === 1 ? "has" : "have"} no dollar price yet.{" "}
          {reanchored === 1 ? "Its" : "Their"} dollar price is worked out from{" "}
          {reanchored === 1 ? "its" : "their"} current price at the shop rate,{" "}
          {formatRate(dry.appliedRate)}. Then {reanchored === 1 ? "it moves" : "they move"} to the new rate
          too.
        </p>
      )}

      {movers.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">Biggest moves</p>
          <ul className="divide-y divide-border">
            {movers.map((m) => (
              <li key={`${m.kind}-${m.id}`} className="space-y-0.5 py-2 text-sm">
                <p className="truncate text-foreground" title={m.name}>
                  {m.name}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span>
                    {m.kind} · {m.sku}
                  </span>
                  <span className="tabular-nums">
                    {formatNaira(m.oldPrice)} →{" "}
                    <span className="font-medium text-foreground">{formatNaira(m.newPrice)}</span>
                  </span>
                  <span
                    className={cn("tabular-nums", m.changePercent >= 0 ? "text-warning-ink" : "text-success-ink")}
                  >
                    {formatChange(m.changePercent)}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Picks linked items of one catalogue, one at a time, into a chip list. */
function LinkedItemPicker({
  kind,
  picked,
  onAdd,
  onRemove,
}: {
  kind: "product" | "part";
  picked: FxTaxonomyOption[];
  onAdd: (item: FxTaxonomyOption) => void;
  onRemove: (id: string) => void;
}) {
  const [term, setTerm] = useState("");
  // A new key after each pick empties the picker's own search box.
  const [round, setRound] = useState(0);
  const { data: results = [], isFetching } = useFxLinkedSearch(kind, term);
  const noun = kind === "product" ? "products" : "parts";

  return (
    <div className="space-y-2">
      <ItemScopePicker
        key={round}
        label={kind === "product" ? "Products" : "Parts"}
        noun={`linked ${noun}`}
        selected={null}
        onSelect={(item) => {
          onAdd(item);
          setTerm("");
          setRound((r) => r + 1);
        }}
        onClear={() => undefined}
        onTermChange={setTerm}
        results={results}
        isFetching={isFetching}
        hint={`Only ${noun} that follow the dollar are offered.`}
      />
      {picked.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {picked.map((item) => (
            <li
              key={item.id}
              className="flex max-w-full items-center gap-1.5 overflow-hidden rounded-md border border-border bg-muted/40 py-1 pl-2.5 pr-1.5 text-xs"
            >
              <span className="truncate text-foreground" title={item.name}>
                {item.name}
              </span>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`Remove ${item.name}`}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <AppIcon icon="solar:close-circle-linear" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Emergency tools on `/pricing/fx` (backend PR #384). "Fetch rate now" asks
 * the sources and changes nothing. "Apply a rate to a selection" reprices only
 * the selected linked items: dry run first, then apply after a countdown. The
 * shop rate, the settings and a waiting run never change. SUPER_ADMIN only:
 * the caller renders this for super admins alone.
 */
export function FxEmergencyTools() {
  const ids = useId();
  const { data: status } = useFxStatus();
  const live = useFxLiveRate();
  const preview = useFxPreviewScoped();
  const apply = useFxApplyScoped();
  const { data: categoryTree = [] } = useFxCategories();
  const { data: brands = [] } = useFxBrands();
  const categories = useMemo(() => flattenCategories(categoryTree), [categoryTree]);

  const [rateText, setRateText] = useState("");
  const [rateError, setRateError] = useState<string | null>(null);
  const [sel, setSel] = useState<FxSelection>(EMPTY_SELECTION);

  const notSetUp = status != null && status.settings.appliedRate == null;
  const mismatch = status ? rateSourceMismatch(status.sources) : null;
  const parsed = parseOfficialRate(rateText);
  const scope = selectionToScope(sel);
  const key = parsed.ok && scope ? scopedKey(parsed.value, scope) : null;
  const hasArea = sel.categoryId != null || sel.brandId != null;

  // A dry run counts only for the rate and selection still in the form.
  const shown =
    preview.data && key != null && scopedKey(preview.data.officialRate, preview.data.scope) === key
      ? preview.data
      : null;

  function fetchNow() {
    live.mutate(undefined, {
      onError: (err) => toast.error(getErrorMessage(err, "The rate was not fetched.")),
    });
  }

  function takeRate(rate: number) {
    setRateText(String(rate));
    setRateError(null);
    document.getElementById(`${ids}-rate`)?.focus();
  }

  function runPreview() {
    if (!parsed.ok) {
      setRateError(parsed.error);
      return;
    }
    if (!scope) return;
    setRateError(null);
    preview.mutate(
      { officialRate: parsed.value, scope },
      { onError: (err) => toast.error(getErrorMessage(err, "The dry run did not load.")) },
    );
  }

  function runApply() {
    if (!shown) return;
    apply.mutate(
      { officialRate: shown.officialRate, scope: shown.scope },
      {
        onSuccess: (res) => {
          preview.reset();
          setSel(EMPTY_SELECTION);
          setRateText("");
          toast.success(`Applying ${formatRate(res.rate)} to the selection. The history shows when it ends.`);
        },
        onError: (err) => toast.error(getErrorMessage(err, "The rate was not applied.")),
      },
    );
  }

  return (
    <Card>
      <CardContent className="space-y-6 p-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Emergency tools</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            For a sudden move in the dollar. These tools do not change the shop rate, the settings,
            the scheduled checks or a change that waits for approval.
          </p>
        </div>

        {/* minmax(0, …): an fr column never shrinks below its content, so a long
            product name would widen the card past the page. */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {/* Fetch the rate now */}
          <section className="min-w-0 space-y-4">
            <SectionHead
              icon="solar:download-minimalistic-linear"
              title="Fetch the rate now"
              text="Asks the rate sources now, with the same safety checks as a scheduled check. No price changes."
            />
            <Button variant="outline" onClick={fetchNow} disabled={live.isPending}>
              <AppIcon icon="solar:refresh-linear" className="mr-2 size-4" />
              {live.isPending ? "Fetching…" : "Fetch rate now"}
            </Button>
            {live.data && <LiveRateResult live={live.data} onUse={takeRate} />}
          </section>

          {/* Apply a rate to a selection */}
          <section className="min-w-0 space-y-5 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <SectionHead
              icon="solar:target-linear"
              title="Apply a rate to a selection"
              text="Changes the prices of the selected linked items only, at once, with no approval step."
            />

            {notSetUp ? (
              <p className="text-sm text-muted-foreground">
                Set the first rate for the whole shop before you use this tool.
              </p>
            ) : (
              <>
                {mismatch && (
                  <Warning>
                    <p>
                      The rate checks and this server use different rates. Check the rate you type
                      against the source the checks use, {RATE_SOURCE_LABELS[mismatch.checks]}.
                    </p>
                  </Warning>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-rate`} className="text-xs font-semibold text-muted-foreground">
                    Official rate (₦ for $1)
                  </Label>
                  <Input
                    id={`${ids}-rate`}
                    inputMode="decimal"
                    value={rateText}
                    placeholder="For example 1550"
                    onChange={(e) => {
                      setRateText(e.target.value);
                      setRateError(null);
                    }}
                    aria-invalid={!!rateError}
                    aria-describedby={`${ids}-rate-hint`}
                    className="h-10 max-w-[200px] tabular-nums"
                  />
                  <p
                    id={`${ids}-rate-hint`}
                    className={cn("text-xs", rateError ? "text-destructive-ink" : "text-muted-foreground")}
                  >
                    {rateError ??
                      `The gap of ${live.data?.gapPercent ?? status?.settings.gapPercent ?? 0}% is added. Fetch the rate now, or type it.`}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${ids}-category`} className="text-xs font-semibold text-muted-foreground">
                      Category
                    </Label>
                    <Select
                      value={sel.categoryId ?? ANY}
                      onValueChange={(v) => setSel((s) => ({ ...s, categoryId: v === ANY ? null : v }))}
                    >
                      <SelectTrigger id={`${ids}-category`} className="h-10 w-full">
                        <SelectValue placeholder="No category" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ANY}>No category</SelectItem>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            <span style={{ paddingLeft: `${c.depth * 12}px` }}>{c.name}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`${ids}-brand`} className="text-xs font-semibold text-muted-foreground">
                      Brand
                    </Label>
                    <Select
                      value={sel.brandId ?? ANY}
                      onValueChange={(v) => setSel((s) => ({ ...s, brandId: v === ANY ? null : v }))}
                    >
                      <SelectTrigger id={`${ids}-brand`} className="h-10 w-full">
                        <SelectValue placeholder="No brand" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ANY}>No brand</SelectItem>
                        {brands.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`${ids}-applies`} className="text-xs font-semibold text-muted-foreground">
                      Covers
                    </Label>
                    <Select
                      value={sel.appliesTo}
                      onValueChange={(v) => setSel((s) => ({ ...s, appliesTo: v as FxAppliesTo }))}
                      disabled={!hasArea}
                    >
                      <SelectTrigger id={`${ids}-applies`} className="h-10 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(APPLIES_TO_LABELS) as FxAppliesTo[]).map((k) => (
                          <SelectItem key={k} value={k}>
                            {APPLIES_TO_LABELS[k]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <p className="-mt-2 text-xs text-muted-foreground">
                  A category covers its subcategories. With a category and a brand, an item must match
                  both. Items you pick below always count.
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  <LinkedItemPicker
                    kind="product"
                    picked={sel.products}
                    onAdd={(item) => setSel((s) => ({ ...s, products: addPicked(s.products, item) }))}
                    onRemove={(id) => setSel((s) => ({ ...s, products: s.products.filter((p) => p.id !== id) }))}
                  />
                  <LinkedItemPicker
                    kind="part"
                    picked={sel.parts}
                    onAdd={(item) => setSel((s) => ({ ...s, parts: addPicked(s.parts, item) }))}
                    onRemove={(id) => setSel((s) => ({ ...s, parts: s.parts.filter((p) => p.id !== id) }))}
                  />
                </div>

                {shown && <DryRunResult dry={shown} />}

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                  {!scope && (
                    <p className="text-xs text-muted-foreground">
                      Pick a category, a brand, or some items.
                    </p>
                  )}
                  <Button variant="outline" onClick={runPreview} disabled={!scope || preview.isPending}>
                    <AppIcon icon="solar:eye-linear" className="mr-2 size-4" />
                    {preview.isPending ? "Loading…" : "Dry run"}
                  </Button>
                  <CountdownConfirmButton
                    onConfirm={runApply}
                    disabled={!shown || apply.isPending}
                    words={{ counting: "Applying", plain: "Applies" }}
                  >
                    {shown ? `Apply ${formatRate(shown.rate)} to the selection` : "Dry run first"}
                  </CountdownConfirmButton>
                </div>
              </>
            )}
          </section>
        </div>
      </CardContent>
    </Card>
  );
}
