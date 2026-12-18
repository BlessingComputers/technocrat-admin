"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";

import { PageHeader } from "@/components/shared/page-header";
import { AppIcon } from "@/components/shared/app-icon";
import { ChoiceCard } from "@/components/shared/choice-card";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePermissions } from "@/lib/auth/use-permissions";

import { useCreateDeal, useUpdateDeal } from "../api/deals.queries";
import { dealFormSchema } from "../schemas/deal-form";
import {
  DEAL_MAX_DISCOUNT_PERCENT,
  DEAL_MAX_TARGETS,
  DEAL_MIN_DISCOUNT_PERCENT,
  sharedDiscountMagnitude,
  type DealDetail,
  type UpdateDealInput,
} from "../types/deals";
import {
  dealErrorMessage,
  describeDealEditOutcome,
  describeDealEditPlan,
  describeDuplicateTargets,
  duplicateTargetMap,
  planDealEdit,
  planMovesNoPrice,
} from "../utils/deal-edit";
import { fromDealTimeInput, toDealTimeInput } from "../utils/deal-timing";
import {
  DealTargetRow,
  dealTargetAnchor,
  draftToTarget,
  emptyTargetDraft,
  targetToDraft,
  type DealTargetDraft,
} from "./deal-target-row";

/**
 * `/pricing/deals/new` — create a deal — and `/pricing/deals/[id]/edit`, which
 * passes the saved `deal` in to fill the form.
 *
 * A page, not a dialog: the target builder alone can run to a hundred rows.
 *
 * Everything this form creates is a DRAFT. It deliberately has no start-time
 * field: staff press Start themselves, from the deal's own page, and until
 * they do no price has moved. A draft can be edited (`PATCH`) or deleted
 * until it starts.
 *
 * A running (ACTIVE) deal opens the same form (ask 62, #357), but a save
 * moves prices at once: the backend adds, removes and reprices rules target
 * by target, with no rollback. So the form says what will change and asks
 * first, never sends `startsAt`, and parks the per-target results for the
 * deal's page (`useUpdateDeal`).
 *
 * `copyOf` is the "Run again" path (`/pricing/deals/new?from=<id>`): an ENDED
 * deal cannot be edited or restarted (`DEAL_NOT_EDITABLE`), so its name, notes,
 * coupon rule and targets fill a NEW draft instead. The end time does not come
 * across: the old one has passed, and the backend refuses a past one.
 */
export function DealFormView({
  deal,
  copyOf,
}: { deal?: DealDetail; copyOf?: DealDetail } = {}) {
  const router = useRouter();
  const { can } = usePermissions();
  const createDeal = useCreateDeal();
  const updateDeal = useUpdateDeal();
  const isEdit = !!deal;
  const isRunning = deal?.status === "ACTIVE";
  // What fills the form: the deal being edited, or the one being run again.
  const prefill = deal ?? copyOf;
  const saving = createDeal.isPending || updateDeal.isPending;

  // Read once, on mount: the edit route keys this view by deal id, so a
  // different deal remounts it rather than fighting the typed state.
  const [initialEndsAt] = useState(() => toDealTimeInput(deal?.expiresAt));
  const [initialShared] = useState(() =>
    prefill ? sharedDiscountMagnitude(prefill.targets) : null,
  );

  const [name, setName] = useState(prefill?.name ?? "");
  const [endsAt, setEndsAt] = useState(initialEndsAt);
  const [notes, setNotes] = useState(prefill?.notes ?? "");
  const [allowCouponStacking, setAllowCouponStacking] = useState(
    prefill?.allowCouponStacking ?? false,
  );
  const [uniformDiscount, setUniformDiscount] = useState(
    !prefill || initialShared !== null,
  );
  const [sharedDiscount, setSharedDiscount] = useState(
    initialShared === null ? "" : String(initialShared),
  );
  const [targets, setTargets] = useState<DealTargetDraft[]>(() =>
    prefill && prefill.targets.length > 0
      ? prefill.targets.map(targetToDraft)
      : [emptyTargetDraft()],
  );
  const [error, setError] = useState<string | null>(null);
  // A running deal's save, held while the confirm dialog is open.
  const [pendingRunningSave, setPendingRunningSave] =
    useState<UpdateDealInput | null>(null);

  const canWrite = can("discounts:write") || can("priceMarkup:write");
  const atCap = targets.length >= DEAL_MAX_TARGETS;

  const payloadTargets = useMemo(
    () =>
      targets.map((t) =>
        draftToTarget(t, uniformDiscount ? Number(sharedDiscount) || 0 : null),
      ),
    [targets, sharedDiscount, uniformDiscount],
  );

  // Live, not only on save: picking an item another row already has shows
  // at once, and a 100-row deal shows every repeat together.
  const repeats = useMemo(() => duplicateTargetMap(payloadTargets), [payloadTargets]);

  // Keeps the first row of each scope. The scope is unchanged, so on a
  // running deal this moves no price unless the rows had different discounts.
  const removeRepeats = () =>
    setTargets((rows) => {
      const drop = duplicateTargetMap(rows.map((r) => draftToTarget(r, null)));
      return rows.filter((_, i) => !drop.has(i));
    });

  const updateTarget = (uid: string, next: DealTargetDraft) =>
    setTargets((rows) => rows.map((r) => (r.uid === uid ? next : r)));

  const removeTarget = (uid: string) =>
    setTargets((rows) => rows.filter((r) => r.uid !== uid));

  const addTarget = () =>
    setTargets((rows) => [
      ...rows,
      // Inherit the last row's catalogue: a deal over eight parts should not
      // need eight clicks on the Part toggle.
      emptyTargetDraft(rows[rows.length - 1]?.entityType ?? "product"),
    ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const parsed = dealFormSchema.safeParse({
      name,
      expiresAt: fromDealTimeInput(endsAt),
      allowCouponStacking,
      notes: notes.trim() || undefined,
      targets: targets.map((t, i) => ({
        entityType: t.entityType,
        productId: payloadTargets[i].productId,
        partId: payloadTargets[i].partId,
        categoryId: payloadTargets[i].categoryId,
        brandId: payloadTargets[i].brandId,
        partTypeId: payloadTargets[i].partTypeId,
        discountPercent: Math.abs(payloadTargets[i].markupPercentage),
        label: payloadTargets[i].notes ?? undefined,
      })),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form.");
      return;
    }

    // The repeats banner already says what is wrong; take staff to the row.
    setError(null);
    const firstRepeat = repeats.keys().next();
    if (!firstRepeat.done) {
      document
        .getElementById(dealTargetAnchor(firstRepeat.value))
        ?.scrollIntoView({ block: "center" });
      return;
    }

    if (!deal) {
      const promise = createDeal.mutateAsync({
        name: parsed.data.name,
        ...(parsed.data.expiresAt ? { expiresAt: parsed.data.expiresAt } : {}),
        allowCouponStacking: parsed.data.allowCouponStacking,
        ...(parsed.data.notes ? { notes: parsed.data.notes } : {}),
        targets: payloadTargets,
      });
      toast.promise(promise, {
        loading: "Saving draft…",
        success: "Draft saved. No prices have changed — press Start when ready.",
        error: (err) => dealErrorMessage(err, "Couldn’t save the deal."),
      });
      promise
        .then((saved) => router.push(`/pricing/deals?deal=${saved.id}`))
        .catch(() => {});
      return;
    }

    const data: UpdateDealInput = {
      name: parsed.data.name,
      // Sent only when the field changed. An end time that has already
      // passed loads as empty (the backend refuses a past one), and an
      // untouched empty box must not clear it behind the user's back.
      ...(endsAt !== initialEndsAt ? { expiresAt: parsed.data.expiresAt } : {}),
      allowCouponStacking: parsed.data.allowCouponStacking,
      notes: parsed.data.notes ?? null,
      targets: payloadTargets,
    };

    // A running deal changes prices on save: ask first, unless the save only
    // touches the name, notes or terms.
    if (isRunning && !planMovesNoPrice(planDealEdit(deal, payloadTargets))) {
      setPendingRunningSave(data);
      return;
    }
    save(data);
  };

  const save = (data: UpdateDealInput) => {
    if (!deal) return;
    const promise = updateDeal.mutateAsync({
      id: deal.id,
      data,
      previousTargets: deal.targets,
    });
    toast.promise(promise, {
      loading: isRunning ? "Saving and updating prices…" : "Saving draft…",
      success: (res) =>
        res.results
          ? describeDealEditOutcome({
              results: res.results,
              targetsFailed:
                res.targetsFailed ?? res.results.filter((r) => !r.success).length,
              ruleTermsError: res.ruleTermsError,
              previousTargets: deal.targets,
            })
          : isRunning
            ? "Deal updated."
            : "Draft updated. No prices have changed.",
      error: (err) => dealErrorMessage(err, "Couldn’t save the deal."),
    });
    promise
      .then((saved) => {
        setPendingRunningSave(null);
        router.push(`/pricing/deals?deal=${saved.id}`);
      })
      .catch(() => setPendingRunningSave(null));
  };

  const runningPlan =
    isRunning && deal && pendingRunningSave?.targets
      ? describeDealEditPlan(planDealEdit(deal, pendingRunningSave.targets))
      : "";

  const backHref = prefill
    ? `/pricing/deals?deal=${prefill.id}`
    : "/pricing/deals";

  if (!canWrite) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="items-center justify-center gap-3 py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <AppIcon
              icon="solar:lock-keyhole-minimalistic-linear"
              className="size-7"
            />
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight text-foreground">
              No access to {isEdit ? "edit" : "create"} deals
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              Running a sale needs the{" "}
              <code className="font-mono">discounts:write</code> permission.
              Ask a super admin to grant it.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={
          isRunning
            ? "Edit running deal"
            : isEdit
              ? "Edit draft"
              : copyOf
                ? "Run deal again"
                : "New deal"
        }
        description={
          copyOf
            ? `A copy of “${copyOf.name}”, saved as a new draft. Set a new end time and check the targets. Nothing changes price until you start it.`
            : isRunning
            ? "This deal is live. Saving changes prices right away: a removed target goes back to its next rule or base price, an added one goes on sale."
            : isEdit
            ? "Change the name, the end time, the coupon rule or what is on sale. It stays a draft — nothing changes price until you start it."
            : "A named sale over any mix of products and parts. Saved as a draft — nothing changes price until you start it."
        }
      >
        <Button asChild variant="outline" className="h-10 rounded-lg font-medium">
          <Link href={backHref}>
            <AppIcon icon="solar:alt-arrow-left-linear" className="mr-2 size-4" />
            Deals
          </Link>
        </Button>
      </PageHeader>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="gap-0 space-y-5 p-6">
          <Field
            label="Deal name"
            hint="Shoppers see this on the storefront, so write it for them, not for the back office."
          >
            <Input
              placeholder="e.g. Weekend Laptop Sale"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
          </Field>

          <Field
            label="Ends (optional)"
            hint="Applied to every target when the deal starts. Leave it empty to run until you end it by hand. Prices reset on the next five-minute sweep after this time, not on the minute."
          >
            <Input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="max-w-xs"
            />
          </Field>

          <Field
            label="Internal notes (optional)"
            hint="Staff only. Never shown to shoppers."
          >
            <Textarea
              placeholder="Why this sale is running"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={2}
            />
          </Field>
        </Card>

        <Card className="gap-0 space-y-3 p-6">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Coupons on this deal
          </h2>
          {/* The default is the API's default, and the off state is the one
              that needs explaining: it rejects the code for the WHOLE basket,
              not just the discounted line. */}
          <ChoiceCard
            selected={allowCouponStacking}
            onSelect={() => setAllowCouponStacking(true)}
            title="Shoppers can still use a discount code"
            detail="A code stacks on top of the sale price."
          />
          <ChoiceCard
            selected={!allowCouponStacking}
            onSelect={() => setAllowCouponStacking(false)}
            title="Block discount codes"
            detail="Blocks codes on the WHOLE basket, not just the sale item, for any cart containing something this deal covers."
          />
        </Card>

        <Card className="gap-0 space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                What is on sale
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {targets.length} of {DEAL_MAX_TARGETS} targets. Products and
                parts can be mixed in one deal.
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
              <input
                type="checkbox"
                checked={uniformDiscount}
                onChange={(e) => setUniformDiscount(e.target.checked)}
                className="size-4 accent-primary"
              />
              Same discount for every target
            </label>
          </div>

          {uniformDiscount && (
            <div className="max-w-[14rem] space-y-1.5">
              <Label className="ml-1 text-xs font-semibold text-muted-foreground">
                Discount % ({DEAL_MIN_DISCOUNT_PERCENT}–
                {DEAL_MAX_DISCOUNT_PERCENT})
              </Label>
              <Input
                type="number"
                inputMode="decimal"
                min={DEAL_MIN_DISCOUNT_PERCENT}
                max={DEAL_MAX_DISCOUNT_PERCENT}
                step="0.1"
                placeholder="e.g. 15"
                value={sharedDiscount}
                // Magnitude only — the sign is applied on submit.
                onKeyDown={(e) => {
                  if (["-", "+", "e", "E"].includes(e.key)) e.preventDefault();
                }}
                onChange={(e) =>
                  setSharedDiscount(e.target.value.replace(/[^0-9.]/g, ""))
                }
              />
            </div>
          )}

          <div className="space-y-4">
            {targets.map((draft, index) => (
              <DealTargetRow
                key={draft.uid}
                index={index}
                draft={draft}
                onChange={(next) => updateTarget(draft.uid, next)}
                onRemove={() => removeTarget(draft.uid)}
                canRemove={targets.length > 1}
                repeatOf={repeats.get(index)}
                uniformDiscount={uniformDiscount}
                sharedDiscount={sharedDiscount}
              />
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={addTarget}
            disabled={atCap}
            title={
              atCap ? `A deal takes at most ${DEAL_MAX_TARGETS} targets` : undefined
            }
            className="h-10 w-full rounded-lg font-medium"
          >
            <AppIcon icon="solar:add-circle-linear" className="mr-2 size-4" />
            Add another target
          </Button>
        </Card>

        {repeats.size > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4"
          >
            <p className="min-w-0 flex-1 text-sm font-medium text-destructive-ink">
              {describeDuplicateTargets(repeats, payloadTargets)}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={removeRepeats}
              title="Keeps the first row of each"
              className="h-9 shrink-0 rounded-lg font-medium"
            >
              <AppIcon icon="solar:trash-bin-trash-linear" className="mr-2 size-4" />
              {repeats.size === 1 ? "Remove the repeat" : `Remove ${repeats.size} repeats`}
            </Button>
          </div>
        )}

        {error && (
          <p className="text-sm font-medium text-destructive-ink">{error}</p>
        )}

        {/* The door that does close, stated next to the button before it. */}
        <div className="rounded-lg border border-border bg-muted/20 p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {isRunning
              ? "Each change applies on its own. If one fails, the others still apply, and the deal’s page says which one failed. To take everything off sale, end the deal."
              : "You can edit or delete a draft until you start it. Once it is running, you can still edit it, and every save changes prices at once."}
          </p>
        </div>

        <div className="flex gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(backHref)}
            className="h-11 flex-1 rounded-lg font-medium text-muted-foreground"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="h-11 flex-[2] rounded-lg bg-primary font-semibold text-primary-foreground"
          >
            {saving
              ? "Saving…"
              : isRunning
                ? "Save and update prices"
                : isEdit
                  ? "Save changes"
                  : "Save draft"}
          </Button>
        </div>
      </form>

      <ConfirmModal
        isOpen={pendingRunningSave !== null}
        onClose={() => setPendingRunningSave(null)}
        onConfirm={() => pendingRunningSave && save(pendingRunningSave)}
        title="Change prices on this live deal?"
        description={`Targets: ${runningPlan || "no change"}. Prices change as soon as you confirm. A removed target goes back to its next rule or base price. Nothing rolls back if one change fails.`}
        confirmText="Save and update prices"
        isPending={updateDeal.isPending}
      />
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="ml-1 text-xs font-semibold text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && <p className="ml-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
