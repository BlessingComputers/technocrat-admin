"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "react-hot-toast";

import { getErrorMessage } from "@/lib/api/error-message";
import { isUnreadableImage } from "@/lib/api/error";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { AppIcon } from "@/components/shared/app-icon";

import {
  usePartCategories,
  usePartBrands,
  usePartTypes,
  useBulkCreateParts,
  useBulkUploadPartImages,
  usePartBulkBatchStatus,
  useBulkLinkParts,
  useFindPartDuplicates,
  useLinkPart,
  useProductParts,
} from "../api/parts.queries";
import type { UploadedImageMeta } from "../types/parts";
import { chunkBySize } from "../utils/image-chunks";
import {
  partsBulkDraftStore,
  type LoadedPartsDraft,
} from "../utils/bulk-draft-store";
import { AiPastePanel } from "./bulk/ai-paste-panel";
import { BulkPartCard } from "./bulk/bulk-part-card";
import { BulkPartResultModal } from "./bulk/bulk-part-result-modal";
import { PartRestoreModal } from "./bulk/part-restore-modal";
import {
  DuplicatePartsDialog,
  type DuplicateReviewItem,
} from "./duplicate-parts-dialog";
import type { DuplicateDecision } from "../utils/part-duplicates";
import {
  applySellMarkup,
  buildBulkPartsPayload,
  createdPartIdChunks,
  findDuplicatePartNumbers,
  formatNaira,
  newBulkPartRow,
  revokeLocalImagePreviews,
  validateBulkPartRow,
  type BulkPartRow,
} from "./bulk/bulk-part-helpers";
import { parseNairaNullable } from "../schemas/part-form";
import { Card } from "@/components/ui/card";
import type { PartProductContext } from "./form/part-form";

const DEFAULT_MARKUP_PCT = 0;

/** Merge Step-1 CDN metadata into rows by image key. */
function mergeUploaded(
  base: BulkPartRow[],
  uploadedByKey: Record<string, UploadedImageMeta>,
): BulkPartRow[] {
  return base.map((r) => ({
    ...r,
    images: r.images.map((img) =>
      !img.uploaded && uploadedByKey[img.key]
        ? {
            ...img,
            uploaded: uploadedByKey[img.key],
            preview: uploadedByKey[img.key].url,
          }
        : img,
    ),
  }));
}

interface BulkPartsViewProps {
  /** Scopes the batch to a product: rows inherit its SKU + taxonomy, and the
   *  created parts are linked to it when the batch finishes. */
  productContext?: PartProductContext;
}

/**
 * Parts bulk upload + AI smart paste (routes `/catalogues/parts/bulk` and,
 * product-scoped, `/catalogues/[id]/parts/bulk`).
 */
export function BulkPartsView({ productContext }: BulkPartsViewProps = {}) {
  const { data: categories = [] } = usePartCategories();
  const { data: brands = [] } = usePartBrands();
  const { data: partTypes = [] } = usePartTypes();
  const bulkCreate = useBulkCreateParts();
  const imageUpload = useBulkUploadPartImages();
  const { mutateAsync: linkParts } = useBulkLinkParts();
  const { mutateAsync: linkPart } = useLinkPart();
  const findDuplicates = useFindPartDuplicates();
  const { data: productParts } = useProductParts(productContext?.productId);
  const linkedPartIds = useMemo(
    () =>
      new Set(
        Object.values(productParts ?? {})
          .flat()
          .map((l) => l.part.id),
      ),
    [productParts],
  );
  const draftScope = productContext?.productId ?? "standalone";

  const [rows, setRows] = useState<BulkPartRow[]>([]);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [markupPct, setMarkupPct] = useState(DEFAULT_MARKUP_PCT);
  const [imageProgress, setImageProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const { data: batch } = usePartBulkBatchStatus(batchId);

  // Duplicate check before upload: rows that look like existing parts wait
  // here until staff choose, row by row, to attach, leave out or upload.
  const [review, setReview] = useState<{
    rows: BulkPartRow[];
    items: DuplicateReviewItem[];
  } | null>(null);
  const [resolving, setResolving] = useState(false);

  // ── Draft persistence ──────────────────────────────────────────────
  const [draft, setDraft] = useState<{
    pending: LoadedPartsDraft | null;
    ready: boolean;
  }>({ pending: null, ready: false });

  useEffect(() => {
    const loaded = partsBulkDraftStore.load(draftScope);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft({ pending: loaded, ready: loaded === null });
  }, [draftScope]);

  useEffect(() => {
    if (!draft.ready) return;
    const t = setTimeout(() => {
      if (rows.length > 0) partsBulkDraftStore.save(draftScope, rows);
      else partsBulkDraftStore.clear(draftScope);
    }, 400);
    return () => clearTimeout(t);
  }, [rows, draft.ready, draftScope]);

  const rowsRef = useRef<BulkPartRow[]>([]);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => () => revokeLocalImagePreviews(rowsRef.current), []);

  // Prune succeeded rows when the batch completes (positional + name check).
  const submittedRef = useRef<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (batch?.status !== "completed" || !batch.results) return;
    const submitted = submittedRef.current;
    const succeededIds = new Set(
      batch.results
        .filter((r) => r.success)
        .map((r) => {
          const s = submitted[r.row - 1];
          return s && s.name === r.partName?.trim() ? s.id : undefined;
        })
        .filter((id): id is string => id !== undefined),
    );
    if (succeededIds.size === 0) return;
    revokeLocalImagePreviews(
      rowsRef.current.filter((r) => succeededIds.has(r.id)),
    );
    setRows((prev) => prev.filter((r) => !succeededIds.has(r.id)));
  }, [batch]);

  // Product-scoped: link the parts the batch created to the product, once per
  // batch. If a link call fails the parts still exist — point staff at
  // "Attach existing" rather than losing the work.
  const linkedBatchRef = useRef<string | null>(null);
  useEffect(() => {
    if (!productContext || !batchId || !batch?.results) return;
    if (batch.status !== "completed" && batch.status !== "failed") return;
    if (linkedBatchRef.current === batchId) return;
    linkedBatchRef.current = batchId;
    const chunks = createdPartIdChunks(batch.results);
    if (chunks.length === 0) return;
    const count = chunks.flat().length;
    const promise = (async () => {
      for (const ids of chunks) {
        await linkParts({
          productId: productContext.productId,
          data: { parts: ids.map((partId) => ({ partId, sortOrder: 0 })) },
        });
      }
    })();
    toast.promise(promise, {
      loading: `Linking ${count} part(s) to the product…`,
      success: `${count} part(s) linked to the product`,
      error:
        "Parts created, but some weren't linked to the product. Attach them from the product's Parts tab.",
    });
    promise.catch(() => {});
  }, [batch, batchId, productContext, linkParts]);

  const backHref = productContext
    ? `/catalogues/${productContext.productId}`
    : "/catalogues/parts";

  const duplicatePartNumbers = findDuplicatePartNumbers(rows);
  const validCount = rows.filter(
    (r) => validateBulkPartRow(r, duplicatePartNumbers).length === 0,
  ).length;
  const batchTerminal =
    batch?.status === "completed" || batch?.status === "failed";
  const processing = batchId !== null && !batchTerminal;
  const importBusy =
    imageUpload.isPending ||
    bulkCreate.isPending ||
    processing ||
    findDuplicates.isPending ||
    review !== null ||
    resolving;

  // Product-scoped rows inherit the product's SKU + taxonomy where the row has none.
  const withProductDefaults = (r: BulkPartRow): BulkPartRow =>
    productContext
      ? {
          ...r,
          ownerSku: r.ownerSku || productContext.ownerSku,
          categoryId: r.categoryId || (productContext.categoryId ?? ""),
          brandId: r.brandId || (productContext.brandId ?? ""),
        }
      : r;
  const addRows = (newRows: BulkPartRow[]) =>
    setRows((prev) => [...prev, ...newRows.map(withProductDefaults)]);
  const updateRow = (id: string, patch: Partial<BulkPartRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id: string) => {
    const removed = rows.find((r) => r.id === id);
    if (removed) revokeLocalImagePreviews([removed]);
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleMarkupChange = (pct: number) => {
    setMarkupPct(pct);
    setRows((prev) =>
      prev.map((r) => {
        const cost = parseNairaNullable(r.costPrice);
        return cost != null
          ? { ...r, price: formatNaira(applySellMarkup(cost, pct)) }
          : r;
      }),
    );
  };

  const continueDraft = () => {
    if (draft.pending) setRows(draft.pending.rows);
    setDraft({ pending: null, ready: true });
  };
  const discardDraft = () => {
    partsBulkDraftStore.clear(draftScope);
    setDraft({ pending: null, ready: true });
  };

  const submitBatch = async (rowsToSubmit: BulkPartRow[]) => {
    const payload = buildBulkPartsPayload(rowsToSubmit);
    const promise = bulkCreate.mutateAsync(payload);
    toast.promise(promise, {
      loading: `Queuing ${rowsToSubmit.length} part(s)…`,
      success: "Batch queued",
      error: (err) => getErrorMessage(err, "Failed to queue batch"),
    });
    try {
      const result = await promise;
      setResultDismissed(false);
      setBatchId(result.batchId);
    } catch {
      /* toast surfaced */
    }
  };

  const runImageUploadAndSubmit = async (rowsToImport: BulkPartRow[]) => {
    let workingRows = rowsToImport;
    const pending = workingRows.flatMap((r) =>
      r.images
        .filter((img) => img.file && !img.uploaded)
        .map((img) => ({ file: img.file!, key: img.key })),
    );
    if (pending.length > 0) {
      const toastId = toast.loading(`Uploading ${pending.length} image(s)…`);
      let uploaded = 0;
      setImageProgress({ completed: 0, total: pending.length });
      const chunks = chunkBySize(pending, (p) => p.file.size, undefined, 1);
      const unreadable: string[] = [];
      let stopped = false;
      for (const chunk of chunks) {
        try {
          const res = await imageUpload.mutateAsync(chunk);
          uploaded += Object.keys(res).length;
          workingRows = mergeUploaded(workingRows, res);
          const byId = new Map(workingRows.map((r) => [r.id, r]));
          setRows((prev) => prev.map((r) => byId.get(r.id) ?? r));
          setImageProgress({ completed: uploaded, total: pending.length });
          toast.loading(`Uploading images… ${uploaded} / ${pending.length}`, {
            id: toastId,
          });
        } catch (err) {
          if (isUnreadableImage(err)) {
            unreadable.push(...chunk.map((p) => p.file.name));
            continue;
          }
          // Rate limit, network or 5xx: create the parts without the
          // still-pending images, and say why.
          toast.error(
            `${getErrorMessage(err, "Some images failed to upload")} — creating parts without them`,
            { id: toastId },
          );
          stopped = true;
          break;
        }
      }
      if (unreadable.length > 0) {
        toast.error(
          `${unreadable.length} photo(s) couldn't be read and were left out: ${unreadable.join(", ")}. Re-save them as JPEG, PNG or WebP and add them after import.`,
          { ...(stopped ? {} : { id: toastId }), duration: 10_000 },
        );
      } else if (!stopped) {
        toast.dismiss(toastId);
      }
      setImageProgress(null);
    }
    await submitBatch(workingRows);
  };

  const handleImport = async () => {
    const workingRows = rows.filter(
      (r) => validateBulkPartRow(r, duplicatePartNumbers).length === 0,
    );
    if (workingRows.length === 0) {
      toast.error("No valid rows to upload");
      return;
    }

    const toastId = toast.loading(
      `Checking ${workingRows.length} part(s) against the catalogue…`,
    );
    let found: Awaited<ReturnType<typeof findDuplicates.mutateAsync>>;
    try {
      found = await findDuplicates.mutateAsync(
        workingRows.map((r) => ({ name: r.name, partNumber: r.partNumber })),
      );
    } catch {
      found = { matches: workingRows.map(() => []), failed: workingRows.length };
    }
    if (found.failed > 0) {
      toast.error(
        `Could not check ${found.failed} part(s) for an existing copy.`,
        { id: toastId },
      );
    } else {
      toast.dismiss(toastId);
    }

    const items: DuplicateReviewItem[] = workingRows.flatMap((r, i) => {
      const matches = found.matches[i] ?? [];
      return matches.length > 0
        ? [{ key: r.id, name: r.name, partNumber: r.partNumber, matches }]
        : [];
    });
    if (items.length > 0) {
      setReview({ rows: workingRows, items });
      return;
    }
    await startUpload(workingRows);
  };

  const startUpload = async (rowsToUpload: BulkPartRow[]) => {
    submittedRef.current = rowsToUpload.map((r) => ({
      id: r.id,
      name: r.name.trim(),
    }));
    await runImageUploadAndSubmit(rowsToUpload);
  };

  /**
   * Applies the review: attach the chosen existing parts (one link call each,
   * so each earns the uploader an update), drop attached and left-out rows,
   * and upload the rest. A row whose attach fails stays in the grid.
   */
  const onReviewConfirm = async (decisions: Record<string, DuplicateDecision>) => {
    if (!review) return;
    const kindOf = (r: BulkPartRow) => decisions[r.id]?.kind ?? "upload";
    const failedIds = new Set<string>();

    const toAttach = review.rows.filter((r) => kindOf(r) === "attach");
    if (toAttach.length > 0 && productContext) {
      setResolving(true);
      const toastId = toast.loading(`Attaching ${toAttach.length} existing part(s)…`);
      for (const r of toAttach) {
        const d = decisions[r.id];
        if (d?.kind !== "attach") continue;
        try {
          await linkPart({
            productId: productContext.productId,
            data: { partId: d.partId, sortOrder: 0 },
          });
        } catch {
          failedIds.add(r.id);
        }
      }
      setResolving(false);
      const attached = toAttach.length - failedIds.size;
      if (failedIds.size > 0) {
        toast.error(
          `${attached} of ${toAttach.length} existing part(s) attached. The rest stay in the list.`,
          { id: toastId },
        );
      } else {
        toast.success(`${attached} existing part(s) attached to the product`, {
          id: toastId,
        });
      }
    }

    const dropped = review.rows.filter(
      (r) => kindOf(r) !== "upload" && !failedIds.has(r.id),
    );
    if (dropped.length > 0) {
      const droppedIds = new Set(dropped.map((r) => r.id));
      revokeLocalImagePreviews(dropped);
      setRows((prev) => prev.filter((r) => !droppedIds.has(r.id)));
    }

    const toUpload = review.rows.filter((r) => kindOf(r) === "upload");
    setReview(null);
    if (toUpload.length > 0) await startUpload(toUpload);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary-ink"
      >
        <AppIcon icon="solar:alt-arrow-left-linear" className="size-4" />
        {productContext ? "Product" : "Parts"}
      </Link>

      <PageHeader
        title={
          productContext
            ? `Bulk Upload Parts for ${productContext.ownerSku || "this product"}`
            : "Bulk Upload Parts"
        }
        description={
          productContext
            ? "Paste a supplier list for AI to structure, review the rows, then upload — every part created is linked to this product."
            : "Paste a supplier list for AI to structure, review the rows, then upload — also the quickest way to add a single part."
        }
      />

      <PartRestoreModal
        open={!!draft.pending}
        partCount={draft.pending?.rows.length ?? 0}
        savedAt={draft.pending?.savedAt ?? 0}
        onContinue={continueDraft}
        onDiscard={discardDraft}
      />

      {review && (
        <DuplicatePartsDialog
          open
          items={review.items}
          productLabel={
            productContext ? productContext.ownerSku || "this product" : undefined
          }
          linkedPartIds={linkedPartIds}
          allowSkip
          busy={resolving}
          onCancel={() => setReview(null)}
          onConfirm={(d) => void onReviewConfirm(d)}
        />
      )}

      <AiPastePanel
        categories={categories}
        brands={brands}
        partTypes={partTypes}
        markupPct={markupPct}
        onParsed={addRows}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {rows.length} row{rows.length === 1 ? "" : "s"} ·{" "}
          <span className="font-semibold text-foreground">{validCount} ready</span>
          {rows.length - validCount > 0 && (
            <>
              {" · "}
              <span className="font-semibold text-warning-ink">
                {rows.length - validCount} need
                {rows.length - validCount === 1 ? "s" : ""} attention
              </span>
            </>
          )}
        </p>
        <div className="flex items-center gap-2">
          <label
            htmlFor="parts-markup"
            className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-muted-foreground"
            title="Selling price = cost price + this percentage"
          >
            Markup %
            <Input
              id="parts-markup"
              type="number"
              min={0}
              step={1}
              value={markupPct}
              onChange={(e) =>
                handleMarkupChange(Math.max(0, e.target.valueAsNumber || 0))
              }
              className="h-10 w-20 text-sm font-semibold"
            />
          </label>
          <Button
            variant="outline"
            className="h-10 rounded-lg font-medium"
            onClick={() => addRows([newBulkPartRow()])}
          >
            <AppIcon icon="solar:add-circle-linear" className="mr-2 size-4" />
            Add Row
          </Button>
          <Button
            className="h-10 rounded-lg font-semibold"
            onClick={handleImport}
            disabled={validCount === 0 || importBusy}
          >
            <AppIcon
              icon={importBusy ? "solar:refresh-linear" : "solar:cloud-upload-linear"}
              className={importBusy ? "mr-2 size-4 animate-spin" : "mr-2 size-4"}
            />
            {importBusy ? "Uploading…" : `Upload ${validCount || ""} Part${validCount === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>

      {(imageProgress || processing) && (
        <div className="space-y-1.5 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-foreground">
              {imageProgress
                ? `Uploading images ${imageProgress.completed}/${imageProgress.total}`
                : `Processing batch… ${batch?.processedParts ?? 0}/${batch?.totalParts ?? 0}`}
            </span>
            {imageProgress && (
              <span className="tabular-nums text-muted-foreground">
                {Math.round((imageProgress.completed / imageProgress.total) * 100)}%
              </span>
            )}
          </div>
          <Progress
            value={
              imageProgress
                ? (imageProgress.completed / imageProgress.total) * 100
                : batch && batch.totalParts
                  ? (batch.processedParts / batch.totalParts) * 100
                  : 10
            }
            className="h-1.5"
          />
        </div>
      )}

      {rows.length === 0 ? (
        <Card className="gap-0 border-dashed py-16 text-center">
          <AppIcon
            icon="solar:cpu-bolt-linear"
            className="mx-auto mb-3 size-12 text-muted-foreground/30"
          />
          <h3 className="font-semibold text-foreground">No parts yet</h3>
          <p className="text-sm text-muted-foreground">
            Paste a list above, or add a row to enter one manually.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <BulkPartCard
              key={row.id}
              row={row}
              categories={categories}
              brands={brands}
              partTypes={partTypes}
              duplicatePartNumbers={duplicatePartNumbers}
              onChange={updateRow}
              onRemove={removeRow}
            />
          ))}
        </div>
      )}

      <BulkPartResultModal
        open={batchTerminal && !resultDismissed}
        batch={batch}
        onUploadMore={() => {
          setResultDismissed(true);
          setBatchId(null);
        }}
        onClose={() => setResultDismissed(true)}
        backHref={productContext ? backHref : undefined}
      />
    </div>
  );
}
