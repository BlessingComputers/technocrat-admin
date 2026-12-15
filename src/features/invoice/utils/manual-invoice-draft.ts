import {
  EMPTY_MANUAL_INVOICE_FORM,
  type ManualInvoiceFormState,
} from "../schemas/manual-invoice";

/**
 * Keeps the in-progress Create Invoice form in localStorage, so a reload or a
 * stray click away does not lose the customer and the items. The page restores
 * the draft on mount, and clears it when the invoice is created or the staff
 * member clears the form. One draft per browser: the page has no other scope.
 */

const KEY = "bl_manual_invoice_draft";
// Bump when ManualInvoiceFormState changes shape, so old drafts are dropped.
const DRAFT_VERSION = 1;
const TTL_MS = 24 * 60 * 60 * 1000; // 24h

interface DraftBlob {
  version: number;
  savedAt: number;
  form: ManualInvoiceFormState;
}

export interface LoadedManualInvoiceDraft {
  form: ManualInvoiceFormState;
  savedAt: number;
}

/** True when the form holds nothing the staff member typed. */
export function isBlankManualInvoiceForm(form: ManualInvoiceFormState): boolean {
  return (Object.keys(EMPTY_MANUAL_INVOICE_FORM) as (keyof ManualInvoiceFormState)[]).every(
    (key) => JSON.stringify(form[key]) === JSON.stringify(EMPTY_MANUAL_INVOICE_FORM[key]),
  );
}

export const manualInvoiceDraftStore = {
  save(form: ManualInvoiceFormState): void {
    if (typeof window === "undefined") return;
    try {
      const blob: DraftBlob = { version: DRAFT_VERSION, savedAt: Date.now(), form };
      localStorage.setItem(KEY, JSON.stringify(blob));
    } catch (err) {
      console.error("Failed to save the invoice draft:", err);
    }
  },

  /** Returns a current, unexpired draft, else null (and removes a bad one). */
  load(): LoadedManualInvoiceDraft | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const blob = JSON.parse(raw) as DraftBlob;
      if (
        blob.version !== DRAFT_VERSION ||
        Date.now() - blob.savedAt > TTL_MS ||
        !blob.form ||
        typeof blob.form !== "object"
      ) {
        manualInvoiceDraftStore.clear();
        return null;
      }
      // Spread over the empty form so a field added later still has a value.
      const form = { ...EMPTY_MANUAL_INVOICE_FORM, ...blob.form };
      if (!Array.isArray(form.lineItems)) form.lineItems = [];
      return { form, savedAt: blob.savedAt };
    } catch {
      manualInvoiceDraftStore.clear();
      return null;
    }
  },

  clear(): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};
