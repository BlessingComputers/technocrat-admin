"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AppIcon } from "@/components/shared/app-icon";
import { cn } from "@/lib/utils/cn";
import type { Part } from "../types/parts";
import type { DuplicateDecision, PartMatch } from "../utils/part-duplicates";

/** One new part that looks like parts already in the catalogue. */
export interface DuplicateReviewItem {
  key: string;
  name: string;
  partNumber: string;
  matches: PartMatch<Part>[];
}

interface DuplicatePartsDialogProps {
  open: boolean;
  items: DuplicateReviewItem[];
  /** Set when the new parts are for one product: enables "Use this part". */
  productLabel?: string;
  /** DB ids of parts already linked to that product. */
  linkedPartIds?: ReadonlySet<string>;
  /** Bulk upload can drop a row; the single form has Cancel for that. */
  allowSkip: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (decisions: Record<string, DuplicateDecision>) => void;
}

/**
 * Shown before a create when a new part looks like an existing one. Staff pick,
 * for each new part, an existing part to attach instead, skip it, or say it is
 * a different part. Mount it only while a review is open, so choices reset
 * each time.
 */
export function DuplicatePartsDialog({
  open,
  items,
  productLabel,
  linkedPartIds,
  allowSkip,
  busy,
  onCancel,
  onConfirm,
}: DuplicatePartsDialogProps) {
  const [decisions, setDecisions] = useState<Record<string, DuplicateDecision>>({});
  const canAttach = productLabel !== undefined;
  const decide = (key: string, d: DuplicateDecision) =>
    setDecisions((prev) => ({ ...prev, [key]: d }));

  const chosen = Object.values(decisions);
  const allDecided = items.every((i) => decisions[i.key]);
  const count = (kind: DuplicateDecision["kind"]) =>
    chosen.filter((d) => d.kind === kind).length;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {items.length === 1
              ? "This part may already exist"
              : `${items.length} parts may already exist`}
          </DialogTitle>
          <DialogDescription>
            {canAttach
              ? `One part can fit many products. Use the existing part for ${productLabel}: attaching it earns you an update, and the catalogue keeps one copy.`
              : "One part can fit many products. Open the existing part, then attach it from each product's Parts tab, so the catalogue keeps one copy."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {items.map((item) => {
            const decision = decisions[item.key];
            return (
              <section
                key={item.key}
                className="space-y-2.5 rounded-lg border border-border p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {item.name}
                  </p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {item.partNumber.trim() || "No part number"}
                  </p>
                </div>

                <ul className="space-y-1.5">
                  {item.matches.map(({ part, reason }) => {
                    const isLinked = linkedPartIds?.has(part.id) ?? false;
                    const isChosen =
                      decision?.kind === "attach" && decision.partId === part.id;
                    return (
                      <MatchRow
                        key={part.id}
                        part={part}
                        reason={reason}
                        isLinked={isLinked}
                        isChosen={isChosen}
                        onUse={
                          canAttach && !isLinked
                            ? () => decide(item.key, { kind: "attach", partId: part.id })
                            : undefined
                        }
                      />
                    );
                  })}
                </ul>

                <div className="flex flex-wrap justify-end gap-2">
                  {allowSkip && (
                    <Button
                      type="button"
                      size="sm"
                      variant={decision?.kind === "skip" ? "default" : "outline"}
                      onClick={() => decide(item.key, { kind: "skip" })}
                    >
                      Don&apos;t upload it
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant={decision?.kind === "upload" ? "default" : "outline"}
                    onClick={() => decide(item.key, { kind: "upload" })}
                  >
                    It&apos;s a different part
                  </Button>
                </div>
              </section>
            );
          })}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {allDecided
              ? [
                  count("attach") && `${count("attach")} to attach`,
                  count("upload") && `${count("upload")} to upload`,
                  count("skip") && `${count("skip")} left out`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : `Choose for each part (${chosen.length} of ${items.length} done).`}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              Back to editing
            </Button>
            <Button
              type="button"
              className="font-semibold"
              disabled={!allDecided || busy}
              onClick={() => onConfirm(decisions)}
            >
              {busy && (
                <AppIcon icon="solar:refresh-linear" className="mr-2 size-4 animate-spin" />
              )}
              Continue
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MatchRow({
  part,
  reason,
  isLinked,
  isChosen,
  onUse,
}: {
  part: Part;
  reason: PartMatch["reason"];
  isLinked: boolean;
  isChosen: boolean;
  onUse?: () => void;
}) {
  const image = part.images.find((i) => i.isPrimary)?.url ?? part.images[0]?.url ?? null;
  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-lg border p-2",
        isChosen ? "border-primary bg-primary/5" : "border-border",
      )}
    >
      <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={part.name} className="h-full w-full object-cover" />
        ) : (
          <AppIcon icon="solar:cpu-bolt-linear" className="size-4 text-muted-foreground/50" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{part.name}</p>
        <p className="truncate font-mono text-xs text-muted-foreground">
          {part.partId}
          {part.partNumber ? ` · ${part.partNumber}` : ""}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge variant={reason === "partNumber" ? "warning" : "muted"} className="text-xs">
            {reason === "partNumber" ? "Same part number" : "Similar name"}
          </Badge>
          {!part.isActive && (
            <Badge variant="muted" className="text-xs">
              Inactive
            </Badge>
          )}
          {isLinked && (
            <Badge variant="info" className="text-xs">
              Already on this product
            </Badge>
          )}
        </div>
      </div>
      <a
        href={`/catalogues/parts/${part.partId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-primary-ink hover:underline"
      >
        Open
      </a>
      {onUse && (
        <Button
          type="button"
          size="sm"
          variant={isChosen ? "default" : "outline"}
          onClick={onUse}
          className="shrink-0"
        >
          {isChosen ? "Using this" : "Use this part"}
        </Button>
      )}
    </li>
  );
}
