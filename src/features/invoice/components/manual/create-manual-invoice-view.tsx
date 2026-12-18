"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/shared/app-icon";
import { useStaffSession } from "@/lib/auth/session-context";
import { useCreateManualInvoice } from "../../api/invoice.queries";
import {
  EMPTY_MANUAL_INVOICE_FORM,
  buildManualInvoicePayload,
  createManualInvoiceSchema,
  type ManualInvoiceFormState,
  type ManualLineItemDraft,
} from "../../schemas/manual-invoice";
import { ManualCustomerFields } from "./manual-customer-fields";
import { ManualItemsTable } from "./manual-items-table";
import { ManualChargesSummary } from "./manual-charges-summary";
import { ManualPaymentFields } from "./manual-payment-fields";
import { AddItemModal } from "./add-item-modal";
import { DownloadProformaButton } from "./download-proforma-button";
import { PROFORMA_VALID_DAYS } from "../../utils/invoice-pdf";
import {
  isBlankManualInvoiceForm,
  manualInvoiceDraftStore,
} from "../../utils/manual-invoice-draft";

const BACK_HREF = "/invoices?tab=manual";

/** Create-manual-invoice page (route `/invoices/manual/new`, docs MI-5). */
export function CreateManualInvoiceView() {
  const router = useRouter();
  const { staffSession } = useStaffSession();
  const createMutation = useCreateManualInvoice();

  const [form, setForm] = useState<ManualInvoiceFormState>(
    EMPTY_MANUAL_INVOICE_FORM,
  );
  const [addItemKey, setAddItemKey] = useState(0);
  const [isAddItemOpen, setAddItemOpen] = useState(false);
  /** The row the dialog edits; null when it adds a new item. */
  const [editIndex, setEditIndex] = useState<number | null>(null);

  // ── Draft (survives a reload) ──────────────────────────────────────────
  // `ready` holds autosave until the stored draft is read, so the empty first
  // render cannot overwrite it. `fieldsKey` remounts the customer fields after
  // a restore or a clear, so the address panel opens when it has values.
  const [draft, setDraft] = useState<{ ready: boolean; restoredAt: number | null }>(
    { ready: false, restoredAt: null },
  );
  const [fieldsKey, setFieldsKey] = useState(0);
  const finished = useRef(false);

  useEffect(() => {
    const loaded = manualInvoiceDraftStore.load();
    if (loaded) {
      // One-shot restore from localStorage on mount (the server has no draft).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(loaded.form);
      setFieldsKey((k) => k + 1);
    }
    setDraft({ ready: true, restoredAt: loaded?.savedAt ?? null });
  }, []);

  useEffect(() => {
    if (!draft.ready) return;
    const t = setTimeout(() => {
      if (finished.current) return;
      if (isBlankManualInvoiceForm(form)) manualInvoiceDraftStore.clear();
      else manualInvoiceDraftStore.save(form);
    }, 400);
    return () => clearTimeout(t);
  }, [form, draft.ready]);

  const clearForm = () => {
    manualInvoiceDraftStore.clear();
    setForm(EMPTY_MANUAL_INVOICE_FORM);
    setFieldsKey((k) => k + 1);
    setDraft({ ready: true, restoredAt: null });
  };

  const issuedByName = staffSession
    ? `${staffSession.firstName} ${staffSession.lastName}`.trim()
    : "";

  const update = (patch: Partial<ManualInvoiceFormState>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const saveItem = (item: ManualLineItemDraft) =>
    setForm((prev) => ({
      ...prev,
      lineItems:
        editIndex === null
          ? [...prev.lineItems, item]
          : prev.lineItems.map((existing, i) => (i === editIndex ? item : existing)),
    }));

  const removeItem = (index: number) =>
    setForm((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, i) => i !== index),
    }));

  const openItemDialog = (index: number | null) => {
    setEditIndex(index);
    setAddItemKey((k) => k + 1); // remount → draft from the row, or empty
    setAddItemOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildManualInvoicePayload(form, issuedByName);
    const parsed = createManualInvoiceSchema.safeParse(payload);

    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }

    createMutation.mutate(parsed.data, {
      onSuccess: (created) => {
        finished.current = true;
        manualInvoiceDraftStore.clear();
        const id = created?.manualInvoiceId;
        router.push(id ? `/invoices/manual/${id}` : BACK_HREF);
      },
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      <div className="space-y-1">
        <Link
          href={BACK_HREF}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary-ink transition-colors"
        >
          <AppIcon icon="solar:arrow-left-linear" className="h-3 w-3" />
          Back to invoices
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Create Invoice
        </h1>
        <p className="text-sm font-medium text-muted-foreground">
          Record an offline sale. If the customer pays later, choose
          &ldquo;Not paid yet&rdquo; and mark the invoice paid when the money
          comes in. For a quote, download a pro forma invoice instead. It is
          valid for {PROFORMA_VALID_DAYS} days and is not saved.
        </p>
      </div>

      {draft.restoredAt !== null && (
        <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
          <AppIcon
            icon="solar:history-linear"
            className="h-5 w-5 shrink-0 text-primary-ink"
          />
          <p className="text-sm font-medium text-foreground">
            We restored the form you did not finish (saved{" "}
            {new Date(draft.restoredAt).toLocaleString("en-NG", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            ).
          </p>
          <button
            type="button"
            onClick={clearForm}
            className="ml-auto shrink-0 text-xs font-medium text-muted-foreground hover:text-destructive-ink"
          >
            Clear form
          </button>
        </div>
      )}

      <Card className="p-8">
        <form onSubmit={handleSubmit} className="space-y-8">
          <ManualCustomerFields key={fieldsKey} form={form} onChange={update} />

          <ManualItemsTable
            items={form.lineItems}
            onAddClick={() => openItemDialog(null)}
            onEdit={openItemDialog}
            onRemove={removeItem}
          />

          <ManualChargesSummary form={form} onChange={update} />

          <ManualPaymentFields
            form={form}
            onChange={update}
            issuedByName={issuedByName}
          />

          <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-end">
            <Button
              asChild
              type="button"
              variant="ghost"
              className="h-12 rounded-lg px-8 font-medium text-muted-foreground"
            >
              {/* Cancel means "drop this invoice", so the draft goes too. */}
              <Link href={BACK_HREF} onClick={() => manualInvoiceDraftStore.clear()}>
                Cancel
              </Link>
            </Button>
            <DownloadProformaButton form={form} />
            <Button
              type="submit"
              disabled={createMutation.isPending}
              className="h-12 rounded-lg bg-primary px-12 font-medium text-primary-foreground"
            >
              {createMutation.isPending
                ? "Creating…"
                : form.status === "PENDING"
                  ? "Create Unpaid Invoice"
                  : "Create Invoice"}
            </Button>
          </div>
        </form>
      </Card>

      <AddItemModal
        key={addItemKey}
        isOpen={isAddItemOpen}
        onOpenChange={setAddItemOpen}
        onSave={saveItem}
        initial={editIndex === null ? undefined : form.lineItems[editIndex]}
      />
    </div>
  );
}
