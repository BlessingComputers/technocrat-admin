"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MetaLabel } from "@/components/shared/meta-label";
import type { ProductCategory } from "../../types/products";

interface CategoryMoveDialogProps {
  /** The subcategory to move. The dialog is open while this is set. */
  sub: ProductCategory | null;
  /** Its current parent, left out of the choices. */
  currentParentId: string | null;
  /** Top-level categories. Hidden ones are left out: the backend refuses them. */
  categories: ProductCategory[];
  onClose: () => void;
  onMove: (newParentId: string) => void;
  isMoving: boolean;
}

/**
 * Moves a subcategory under another top-level category through
 * `PATCH /categories/:id/move/:newParentId`. Only top-level targets are
 * offered, so the tree stays two levels deep as the stores expect, although
 * the backend allows three.
 */
export function CategoryMoveDialog({
  sub,
  currentParentId,
  categories,
  onClose,
  onMove,
  isMoving,
}: CategoryMoveDialogProps) {
  const [target, setTarget] = useState("");
  const choices = categories.filter(
    (c) => !c.parentId && c.isActive && c.id !== currentParentId,
  );
  const products = sub?.productCount ?? 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (target) onMove(target);
  };

  return (
    <Dialog
      open={!!sub}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md rounded-lg p-0 border-none overflow-hidden">
        <div className="bg-primary p-6 text-primary-foreground">
          <DialogTitle className="text-xl font-semibold tracking-tight">
            Move “{sub?.name}”
          </DialogTitle>
          <MetaLabel tone="pinned" className="block mt-1">
            Catalog organization
          </MetaLabel>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <Label
              htmlFor="move-target"
              className="text-xs font-semibold text-muted-foreground ml-1"
            >
              New category
            </Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger id="move-target" className="w-full">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {choices.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground ml-1">
              {products === 0
                ? "It has no products."
                : `Its ${products.toLocaleString("en-NG")} ${products === 1 ? "product moves" : "products move"} with it.`}{" "}
              Its store link does not change.
            </p>
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="flex-1 rounded-lg font-medium text-muted-foreground h-11"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isMoving || !target}
              className="flex-2 rounded-lg bg-primary text-primary-foreground font-semibold h-11"
            >
              {isMoving ? "Moving…" : "Move subcategory"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
