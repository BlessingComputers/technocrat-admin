"use client";

import { useMemo, useRef, useState } from "react";
import { Reorder } from "framer-motion";
import { toast } from "react-hot-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { AppIcon } from "@/components/shared/app-icon";
import { CategoriesListSkeleton } from "../products-skeletons";
import { ApiError } from "@/lib/api/error";
import { getErrorMessage } from "@/lib/api/error-message";
import {
  useStaffCategoryTree,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useCreateSubcategory,
  useUpdateSubcategory,
  useDeleteSubcategory,
  useMoveCategory,
  useReorderSubcategories,
} from "../../api/products.queries";
import type { ProductCategory } from "../../types/products";
import {
  filterCategoryTree,
  moveId,
  sameIdSet,
  toReorderPayload,
} from "../../utils/category-tree";
import {
  CategoryFormDialog,
  type CategoryFormValues,
} from "./category-form-dialog";
import {
  AddSubcategoryRow,
  CategoryTreeRow,
  SubcategoryTreeRow,
  type RowMenuItem,
} from "./category-tree-rows";
import { CategoryMoveDialog } from "./category-move-dialog";
import { CategoryBannersSheet } from "./category-banners-sheet";

const conflictMessage = (fallback: string) => (err: unknown) =>
  err instanceof ApiError && err.status === 409
    ? "Has products — reassign or remove them first"
    : getErrorMessage(err, fallback);

/** A subcategory with the parent it sits under, for the edit/delete/move calls. */
interface SubTarget {
  sub: ProductCategory;
  parentId: string;
}

/**
 * Categories as one tree: every top-level category with its subcategories
 * indented under it, all open, so staff never click to see what a category
 * holds. Search filters by name or slug, each category closes on its own, and
 * subcategories move to another category or reorder by drag (or by "Move up"
 * and "Move down" in the row menu).
 */
export function CategoriesPanel() {
  const { data: categories = [], isLoading } = useStaffCategoryTree();

  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  /**
   * Order while a drag runs and until the refetch brings the saved order. Used
   * only while it holds the same ids as the server's group, so a subcategory
   * added, moved away or deleted meanwhile drops the stale order by itself.
   */
  const [orderOverride, setOrderOverride] = useState<Record<string, string[]>>({});
  /** The order the last `onReorder` produced, read when the drag ends. */
  const dragOrder = useRef<Record<string, string[]>>({});

  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const createSub = useCreateSubcategory();
  const updateSub = useUpdateSubcategory();
  const deleteSub = useDeleteSubcategory();
  const moveCategory = useMoveCategory();
  const reorderSubs = useReorderSubcategories();

  // Dialog state. The `key` counters remount the form so it starts clean.
  const [catDialog, setCatDialog] = useState(false);
  const [editingCat, setEditingCat] = useState<ProductCategory | null>(null);
  const [catKey, setCatKey] = useState(0);
  const [deleteCat, setDeleteCat] = useState<ProductCategory | null>(null);
  const [bannersFor, setBannersFor] = useState<ProductCategory | null>(null);

  const [subDialog, setSubDialog] = useState(false);
  const [subParentId, setSubParentId] = useState<string | null>(null);
  const [editingSub, setEditingSub] = useState<ProductCategory | null>(null);
  const [subKey, setSubKey] = useState(0);
  const [deleteSubTarget, setDeleteSubTarget] = useState<SubTarget | null>(null);
  const [moveTarget, setMoveTarget] = useState<SubTarget | null>(null);

  const searching = query.trim().length > 0;
  const nodes = useMemo(() => filterCategoryTree(categories, query), [categories, query]);
  const allNodes = useMemo(() => filterCategoryTree(categories, ""), [categories]);
  const subTotal = allNodes.reduce((sum, n) => sum + n.children.length, 0);
  const allCollapsed =
    allNodes.length > 0 && allNodes.every((n) => collapsed.has(n.category.id));

  const groupOrder = (parentId: string, serverIds: string[]) => {
    const override = orderOverride[parentId];
    return override && sameIdSet(override, serverIds) ? override : serverIds;
  };

  const openCatDialog = (cat: ProductCategory | null) => {
    setEditingCat(cat);
    setCatKey((k) => k + 1);
    setCatDialog(true);
  };
  const openSubDialog = (parentId: string, sub: ProductCategory | null) => {
    setSubParentId(parentId);
    setEditingSub(sub);
    setSubKey((k) => k + 1);
    setSubDialog(true);
  };

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setCollapsed(allCollapsed ? new Set() : new Set(allNodes.map((n) => n.category.id)));

  const submitCategory = (data: CategoryFormValues) => {
    const promise = editingCat
      ? updateCategory.mutateAsync({ categoryId: editingCat.id, data })
      : createCategory.mutateAsync(data);
    toast.promise(promise, {
      loading: editingCat ? "Updating category…" : "Adding category…",
      success: `Category “${data.name}” ${editingCat ? "updated" : "added"}`,
      error: (err) =>
        getErrorMessage(err, `Failed to ${editingCat ? "update" : "add"} category`),
    });
    promise.then(() => setCatDialog(false)).catch(() => {});
  };

  const submitSubcategory = (data: CategoryFormValues) => {
    if (!subParentId) return;
    const promise = editingSub
      ? updateSub.mutateAsync({ categoryId: subParentId, subId: editingSub.id, data })
      : createSub.mutateAsync({ categoryId: subParentId, data });
    toast.promise(promise, {
      loading: editingSub ? "Updating subcategory…" : "Adding subcategory…",
      success: `Subcategory “${data.name}” ${editingSub ? "updated" : "added"}`,
      error: (err) =>
        getErrorMessage(err, `Failed to ${editingSub ? "update" : "add"} subcategory`),
    });
    promise
      .then(() => {
        setSubDialog(false);
        // A new subcategory in a closed category would be out of sight.
        setCollapsed((prev) => {
          if (!prev.has(subParentId)) return prev;
          const next = new Set(prev);
          next.delete(subParentId);
          return next;
        });
      })
      .catch(() => {});
  };

  const confirmDeleteCat = () => {
    if (!deleteCat) return;
    const promise = deleteCategory.mutateAsync(deleteCat.id);
    toast.promise(promise, {
      loading: "Deleting category…",
      success: "Category deleted",
      error: conflictMessage("Failed to delete category"),
    });
    promise.then(() => setDeleteCat(null)).catch(() => {});
  };

  const confirmDeleteSub = () => {
    if (!deleteSubTarget) return;
    const promise = deleteSub.mutateAsync({
      categoryId: deleteSubTarget.parentId,
      subId: deleteSubTarget.sub.id,
    });
    toast.promise(promise, {
      loading: "Deleting subcategory…",
      success: "Subcategory deleted",
      error: conflictMessage("Failed to delete subcategory"),
    });
    promise.then(() => setDeleteSubTarget(null)).catch(() => {});
  };

  const confirmMove = (newParentId: string) => {
    if (!moveTarget) return;
    const parentName =
      allNodes.find((n) => n.category.id === newParentId)?.category.name ?? "the new category";
    const promise = moveCategory.mutateAsync({
      categoryId: moveTarget.sub.id,
      newParentId,
    });
    toast.promise(promise, {
      loading: "Moving subcategory…",
      success: `“${moveTarget.sub.name}” moved to ${parentName}`,
      error: (err) => getErrorMessage(err, "Failed to move subcategory"),
    });
    promise.then(() => setMoveTarget(null)).catch(() => {});
  };

  /** Saves a group's order. On failure the override goes, so the saved order shows again. */
  const saveOrder = (parentId: string, ids: string[]) => {
    setOrderOverride((prev) => ({ ...prev, [parentId]: ids }));
    const promise = reorderSubs.mutateAsync({
      categoryId: parentId,
      order: toReorderPayload(ids),
    });
    toast.promise(promise, {
      loading: "Saving order…",
      success: "Order saved",
      error: (err) => getErrorMessage(err, "Failed to save the order"),
    });
    promise.catch(() =>
      setOrderOverride((prev) => {
        const next = { ...prev };
        delete next[parentId];
        return next;
      }),
    );
  };

  const categoryMenu = (cat: ProductCategory): RowMenuItem[] => [
    { label: "Edit", icon: "solar:pen-2-linear", onSelect: () => openCatDialog(cat) },
    { label: "Banners", icon: "solar:gallery-wide-linear", onSelect: () => setBannersFor(cat) },
    {
      label: "Add subcategory",
      icon: "solar:add-circle-linear",
      onSelect: () => openSubDialog(cat.id, null),
    },
    {
      label: "Delete",
      icon: "solar:trash-bin-trash-linear",
      onSelect: () => setDeleteCat(cat),
      destructive: true,
      separated: true,
    },
  ];

  const subMenu = (
    sub: ProductCategory,
    parentId: string,
    ids: string[],
  ): RowMenuItem[] => {
    const index = ids.indexOf(sub.id);
    return [
      { label: "Edit", icon: "solar:pen-2-linear", onSelect: () => openSubDialog(parentId, sub) },
      {
        label: "Move to…",
        icon: "solar:folder-path-connect-linear",
        onSelect: () => setMoveTarget({ sub, parentId }),
      },
      {
        label: "Move up",
        icon: "solar:arrow-up-linear",
        onSelect: () => saveOrder(parentId, moveId(ids, index, index - 1)),
        disabled: index <= 0,
        separated: true,
      },
      {
        label: "Move down",
        icon: "solar:arrow-down-linear",
        onSelect: () => saveOrder(parentId, moveId(ids, index, index + 1)),
        disabled: index === -1 || index >= ids.length - 1,
      },
      {
        label: "Delete",
        icon: "solar:trash-bin-trash-linear",
        onSelect: () => setDeleteSubTarget({ sub, parentId }),
        destructive: true,
        separated: true,
      },
    ];
  };

  return (
    <>
      <Card className="p-0 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <div className="mr-auto min-w-0">
            <h3 className="flex items-center gap-2 font-semibold text-foreground">
              <AppIcon icon="solar:folder-linear" className="size-5 text-primary-ink" />
              Categories
            </h3>
            {!isLoading && (
              <p className="text-xs text-muted-foreground tabular-nums">
                {allNodes.length} categories · {subTotal} subcategories
              </p>
            )}
          </div>
          <div className="relative w-full sm:w-64">
            <AppIcon
              icon="solar:magnifer-linear"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search categories"
              aria-label="Search categories and subcategories"
              className="h-9 pl-9"
            />
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-9 rounded-lg text-xs font-medium"
            onClick={toggleAll}
            disabled={searching || allNodes.length === 0}
          >
            <AppIcon
              icon={allCollapsed ? "solar:alt-arrow-down-linear" : "solar:alt-arrow-up-linear"}
              className="size-4 mr-1"
            />
            {allCollapsed ? "Expand all" : "Collapse all"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 rounded-lg text-xs font-medium"
            onClick={() => openCatDialog(null)}
          >
            <AppIcon icon="solar:add-circle-linear" className="size-4 mr-1" />
            Add category
          </Button>
        </div>

        {isLoading ? (
          <CategoriesListSkeleton />
        ) : allNodes.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No categories yet.
          </p>
        ) : nodes.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No category or subcategory matches “{query.trim()}”.
          </p>
        ) : (
          <ul className="divide-y divide-border/60" aria-label="Category tree">
            {nodes.map(({ category, children }) => {
              const expanded = searching || !collapsed.has(category.id);
              const fullGroup =
                allNodes.find((n) => n.category.id === category.id)?.children ?? children;
              const ids = groupOrder(
                category.id,
                fullGroup.map((c) => c.id),
              );
              const byId = new Map(children.map((c) => [c.id, c]));
              const shown = ids.flatMap((id) => byId.get(id) ?? []);

              return (
                <li key={category.id}>
                  <CategoryTreeRow
                    category={category}
                    subCount={fullGroup.length}
                    expanded={expanded}
                    canToggle={!searching}
                    onToggle={() => toggle(category.id)}
                    menu={categoryMenu(category)}
                  />
                  {expanded && (
                    <div
                      id={`category-children-${category.id}`}
                      className="ml-[2.6rem] mb-2 border-l border-border sm:ml-[2.85rem]"
                    >
                      {shown.length > 0 && (
                        <Reorder.Group
                          as="ul"
                          axis="y"
                          values={shown.map((c) => c.id)}
                          onReorder={(next: string[]) => {
                            dragOrder.current[category.id] = next;
                            setOrderOverride((prev) => ({ ...prev, [category.id]: next }));
                          }}
                          aria-label={`Subcategories of ${category.name}`}
                        >
                          {shown.map((sub) => (
                            <SubcategoryTreeRow
                              key={sub.id}
                              sub={sub}
                              draggable={!searching && shown.length > 1}
                              onDragEnd={() => {
                                const next = dragOrder.current[category.id];
                                delete dragOrder.current[category.id];
                                const saved = fullGroup.map((c) => c.id);
                                if (next && next.join() !== saved.join()) {
                                  saveOrder(category.id, next);
                                }
                              }}
                              menu={subMenu(sub, category.id, ids)}
                            />
                          ))}
                        </Reorder.Group>
                      )}
                      {!searching && (
                        <ul>
                          <AddSubcategoryRow
                            parentName={category.name}
                            onClick={() => openSubDialog(category.id, null)}
                          />
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <CategoryBannersSheet category={bannersFor} onClose={() => setBannersFor(null)} />

      <CategoryMoveDialog
        key={moveTarget?.sub.id ?? "none"}
        sub={moveTarget?.sub ?? null}
        currentParentId={moveTarget?.parentId ?? null}
        categories={allNodes.map((n) => n.category)}
        onClose={() => setMoveTarget(null)}
        onMove={confirmMove}
        isMoving={moveCategory.isPending}
      />

      <CategoryFormDialog
        key={`cat-${catKey}`}
        isOpen={catDialog}
        onOpenChange={setCatDialog}
        kind="Category"
        initial={editingCat}
        onSubmit={submitCategory}
        isSubmitting={createCategory.isPending || updateCategory.isPending}
      />
      <CategoryFormDialog
        key={`sub-${subKey}`}
        isOpen={subDialog}
        onOpenChange={setSubDialog}
        kind="Subcategory"
        initial={editingSub}
        onSubmit={submitSubcategory}
        isSubmitting={createSub.isPending || updateSub.isPending}
      />

      <ConfirmModal
        isOpen={!!deleteCat}
        onClose={() => setDeleteCat(null)}
        onConfirm={confirmDeleteCat}
        title="Delete category?"
        description={`Remove “${deleteCat?.name ?? ""}” and its organization. Categories with products cannot be deleted.`}
        confirmText="Delete"
        variant="destructive"
        isPending={deleteCategory.isPending}
      />
      <ConfirmModal
        isOpen={!!deleteSubTarget}
        onClose={() => setDeleteSubTarget(null)}
        onConfirm={confirmDeleteSub}
        title="Delete subcategory?"
        description={`Remove “${deleteSubTarget?.sub.name ?? ""}”. Subcategories with products cannot be deleted.`}
        confirmText="Delete"
        variant="destructive"
        isPending={deleteSub.isPending}
      />
    </>
  );
}
