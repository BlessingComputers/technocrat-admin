"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "react-hot-toast";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { cn } from "@/lib/utils/cn";
import { getErrorMessage } from "@/lib/api/error-message";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";

import {
  useAttachPartToProducts,
  useAttachProductSearch,
  usePartProducts,
  useUnlinkPart,
} from "../api/parts.queries";
import type { AttachProductOption, Part } from "../types/parts";
import { attachSummary } from "../utils/part-product-links";

/** One row of the "attached to" list, from either source. */
interface AttachedRow {
  id: string;
  productId: string;
  name: string;
  image: string | null;
  isActive: boolean;
  isHidden: boolean;
  note: string | null;
  skus: string[];
}

const fromOption = (p: AttachProductOption): AttachedRow => ({
  id: p.id,
  productId: p.productId,
  name: p.name,
  image: p.primaryImage,
  isActive: p.isActive,
  isHidden: false,
  note: null,
  skus: [],
});

/**
 * The part details page's product links: which products have this part, and
 * a search to attach it to several more at once. The full list needs backend
 * ask 71 (#383); until then the card lists the products attached on this
 * visit, and each attach reads the product's parts first so a re-link cannot
 * reset an existing link's note and order.
 */
export function PartProductsSection({ part }: { part: Part }) {
  const { data: links, isLoading, isError } = usePartProducts(part.id);
  const listReady = Array.isArray(links);
  const unlink = useUnlinkPart();
  const attach = useAttachPartToProducts();

  const [query, setQuery] = useState("");
  const q = useDebouncedValue(query.trim(), 300);
  const search = useAttachProductSearch(q);
  const [selected, setSelected] = useState<Map<string, AttachProductOption>>(new Map());
  // Without the backend list: the products this visit attached (or found attached).
  const [visit, setVisit] = useState<AttachProductOption[]>([]);
  const [toDetach, setToDetach] = useState<AttachedRow | null>(null);

  const rows: AttachedRow[] = listReady
    ? links.map((l) => ({
        id: l.product.id,
        productId: l.product.productId,
        name: l.product.name,
        image: l.product.primaryImageUrl,
        isActive: l.product.isActive,
        isHidden: l.product.isHidden,
        note: l.compatNote,
        skus: l.product.skus,
      }))
    : visit.map(fromOption);
  const attachedIds = new Set(rows.map((r) => r.id));

  const toggle = (p: AttachProductOption) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(p.id)) next.delete(p.id);
      else next.set(p.id, p);
      return next;
    });

  const handleAttach = async () => {
    const chosen = [...selected.values()];
    if (chosen.length === 0) return;
    const toastId = toast.loading(`Attaching to ${chosen.length} product(s)…`);
    const result = await attach.mutateAsync({
      partUuid: part.id,
      productIds: chosen.map((p) => p.id),
      checkFirst: !listReady,
    });
    const { kind, message } = attachSummary(result);
    if (kind === "success") toast.success(message, { id: toastId });
    else {
      const reason = getErrorMessage(result.failed[0]?.error, "Failed to attach");
      toast.error(`${message} ${reason}`, { id: toastId });
    }

    const done = new Set([...result.attached, ...result.skipped]);
    if (!listReady) {
      setVisit((prev) => [
        ...prev,
        ...chosen.filter((p) => done.has(p.id) && !prev.some((v) => v.id === p.id)),
      ]);
    }
    // Failed products stay selected, so staff can try again.
    setSelected(new Map(chosen.filter((p) => !done.has(p.id)).map((p) => [p.id, p])));
    if (result.failed.length === 0) setQuery("");
  };

  const confirmDetach = () => {
    if (!toDetach) return;
    const row = toDetach;
    const promise = unlink.mutateAsync({ productId: row.id, partId: part.id });
    toast.promise(promise, {
      loading: "Detaching…",
      success: `Detached from ${row.name}`,
      error: (err) => getErrorMessage(err, "Failed to detach"),
    });
    promise
      .then(() => {
        setVisit((prev) => prev.filter((p) => p.id !== row.id));
        setToDetach(null);
      })
      .catch(() => {});
  };

  const results = search.data ?? [];
  const busy = attach.isPending;

  return (
    <Card className="space-y-5 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Attached to products
          </h3>
          <p className="text-xs text-muted-foreground">
            Customers see this part on each of these products.
          </p>
        </div>
        {listReady && (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {rows.length} product{rows.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {/* Attach */}
      <div className="space-y-3">
        <div className="relative">
          <AppIcon
            icon="solar:magnifer-linear"
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
          />
          <Input
            placeholder="Search products to attach this part to…"
            className="h-9 pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={busy}
          />
        </div>

        {q.length >= 2 && (
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {search.isLoading ? (
              <div className="flex items-center justify-center py-6 text-muted-foreground">
                <AppIcon icon="solar:refresh-linear" className="size-5 animate-spin" />
              </div>
            ) : search.isError ? (
              <p className="py-6 text-center text-xs font-medium text-destructive-ink">
                {getErrorMessage(search.error, "Search failed")}
              </p>
            ) : results.length === 0 ? (
              <p className="py-6 text-center text-xs font-medium text-muted-foreground">
                No products match
              </p>
            ) : (
              results.map((p) => {
                const isAttached = attachedIds.has(p.id);
                const isSelected = selected.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isAttached || busy}
                    onClick={() => toggle(p)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors",
                      isAttached
                        ? "cursor-not-allowed border-border bg-muted/40 opacity-60"
                        : isSelected
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/30",
                    )}
                  >
                    <Thumb src={p.primaryImage} alt={p.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {p.name}
                      </p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {p.productId}
                        {p.categoryName ? ` · ${p.categoryName}` : ""}
                      </p>
                    </div>
                    {!p.isActive && !isAttached && (
                      <Badge variant="muted" className="shrink-0 text-xs">
                        Inactive
                      </Badge>
                    )}
                    {isAttached ? (
                      <Badge variant="muted" className="shrink-0 text-xs">
                        Attached
                      </Badge>
                    ) : (
                      <AppIcon
                        icon={isSelected ? "solar:check-circle-bold" : "solar:add-circle-linear"}
                        className={cn(
                          "size-5 shrink-0",
                          isSelected ? "text-primary-ink" : "text-muted-foreground",
                        )}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        )}

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
            {[...selected.values()].map((p) => (
              <span
                key={p.id}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-background py-1 pl-2 pr-1 text-xs font-medium text-foreground"
              >
                <span className="truncate">{p.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => toggle(p)}
                  disabled={busy}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <AppIcon icon="solar:close-circle-linear" className="size-3.5" />
                </button>
              </span>
            ))}
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelected(new Map())}
                disabled={busy}
              >
                Clear
              </Button>
              <Button
                size="sm"
                onClick={() => void handleAttach()}
                disabled={busy}
                className="font-semibold"
              >
                {busy && (
                  <AppIcon icon="solar:refresh-linear" className="mr-2 size-4 animate-spin" />
                )}
                Attach to {selected.size} product{selected.size === 1 ? "" : "s"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Attached list */}
      <div className="space-y-2 border-t border-border pt-4">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive-ink">
            Could not load the products this part is attached to.
          </p>
        ) : (
          <>
            {!listReady && (
              <div className="flex gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
                <AppIcon icon="solar:info-circle-linear" className="mt-0.5 size-4 shrink-0" />
                <p>
                  The full list of products waits for a backend update. Until
                  then, this card shows only the products you attach on this
                  visit. Each product page still lists its parts.
                </p>
              </div>
            )}
            {rows.length === 0
              ? listReady && (
                  <p className="py-4 text-center text-sm italic text-muted-foreground">
                    Not attached to any product yet.
                  </p>
                )
              : rows.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 rounded-lg border border-border p-2"
                  >
                    <Thumb src={r.image} alt={r.name} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/catalogues/${r.id}`}
                        className="block truncate text-sm font-semibold text-foreground hover:text-primary-ink"
                      >
                        {r.name}
                      </Link>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {r.productId}
                        {r.skus.length > 0 ? ` · ${r.skus.join(", ")}` : ""}
                      </p>
                      {r.note && (
                        <p className="truncate text-xs italic text-muted-foreground">
                          {r.note}
                        </p>
                      )}
                    </div>
                    {r.isHidden && (
                      <Badge variant="muted" className="shrink-0 text-xs">
                        Hidden
                      </Badge>
                    )}
                    {!r.isActive && (
                      <Badge variant="muted" className="shrink-0 text-xs">
                        Inactive
                      </Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-muted-foreground hover:text-destructive-ink"
                      onClick={() => setToDetach(r)}
                    >
                      <AppIcon icon="solar:link-broken-linear" className="mr-1.5 size-4" />
                      Detach
                    </Button>
                  </div>
                ))}
          </>
        )}
      </div>

      <ConfirmModal
        isOpen={!!toDetach}
        onClose={() => setToDetach(null)}
        onConfirm={confirmDetach}
        title="Detach part from product?"
        description={`This removes “${part.name}” from “${toDetach?.name ?? ""}”. The part itself is not deleted and can be attached again.`}
        confirmText="Detach"
        variant="destructive"
        isPending={unlink.isPending}
      />
    </Card>
  );
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-cover" />
      ) : (
        <AppIcon icon="solar:laptop-linear" className="size-4 text-muted-foreground/50" />
      )}
    </div>
  );
}
