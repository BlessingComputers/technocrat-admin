"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatPrice } from "@/lib/utils/format";
import { useMarkManualInvoicePaid } from "../../api/invoice.queries";
import { MANUAL_PAYMENT_METHODS } from "../../schemas/manual-invoice";
import {
  buildMarkPaidPayload,
  emptyMarkPaidForm,
  localDateInputValue,
  type MarkPaidFormState,
} from "../../utils/mark-paid";

interface MarkPaidDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  manualInvoiceId: string;
  invoiceLabel: string;
  totalAmount: number;
}

/**
 * Records the payment of an unpaid (PENDING) manual invoice. A short form of
 * three fields, so it stays a dialog, like Add item. The parent remounts it
 * with a changing `key`, so it opens empty each time.
 */
export function MarkPaidDialog({
  isOpen,
  onOpenChange,
  manualInvoiceId,
  invoiceLabel,
  totalAmount,
}: MarkPaidDialogProps) {
  const markPaid = useMarkManualInvoicePaid();
  const [form, setForm] = useState<MarkPaidFormState>(() => emptyMarkPaidForm());
  const [error, setError] = useState<string | null>(null);

  const update = (patch: Partial<MarkPaidFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = buildMarkPaidPayload(form);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    markPaid.mutate(
      { manualInvoiceId, data: result.payload },
      // On a 409 the invoice changed under us: close, and the refreshed page
      // shows what happened.
      {
        onSuccess: () => onOpenChange(false),
        onError: () => onOpenChange(false),
      },
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-lg p-8">
        <DialogTitle className="text-xl font-semibold tracking-tight">
          Mark as paid
        </DialogTitle>
        <DialogDescription className="mb-6 text-sm text-muted-foreground">
          Record the payment for {invoiceLabel} ({formatPrice(totalAmount)}).
        </DialogDescription>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="space-y-2">
            <Label className="text-xs font-medium text-muted-foreground ml-1">
              Payment method <span className="text-destructive-ink">*</span>
            </Label>
            <Select
              value={form.paymentMethod}
              onValueChange={(v) => update({ paymentMethod: v })}
            >
              <SelectTrigger className="h-11 w-full rounded-lg bg-muted/50 border-border font-semibold">
                <SelectValue placeholder="Select method" />
              </SelectTrigger>
              <SelectContent>
                {MANUAL_PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label
              htmlFor="mark-paid-reference"
              className="text-xs font-medium text-muted-foreground ml-1"
            >
              Payment reference
              <span className="text-muted-foreground/60"> (optional)</span>
            </Label>
            <Input
              id="mark-paid-reference"
              placeholder="POS slip or transfer reference"
              maxLength={200}
              value={form.paymentReference}
              onChange={(e) => update({ paymentReference: e.target.value })}
              className="h-11 rounded-lg bg-muted/50 border-border font-semibold"
            />
          </div>

          <div className="space-y-2">
            <Label
              htmlFor="mark-paid-date"
              className="text-xs font-medium text-muted-foreground ml-1"
            >
              Paid on
            </Label>
            <Input
              id="mark-paid-date"
              type="date"
              max={localDateInputValue(new Date())}
              value={form.paidOn}
              onChange={(e) => update({ paidOn: e.target.value })}
              className="h-11 rounded-lg bg-muted/50 border-border font-semibold"
            />
            <p className="ml-1 text-xs font-medium text-muted-foreground">
              Change it if the money came in on an earlier day.
            </p>
          </div>

          {error && (
            <p role="alert" className="ml-1 text-sm font-medium text-destructive-ink">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="h-11 rounded-lg px-6 font-medium text-muted-foreground"
            >
              Not now
            </Button>
            <Button
              type="submit"
              disabled={markPaid.isPending}
              className="h-11 rounded-lg bg-primary px-8 font-medium text-primary-foreground"
            >
              {markPaid.isPending ? "Saving…" : "Mark as paid"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
