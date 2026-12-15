"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/shared/app-icon";
import { paymentBankAccountsQuery } from "../../api/invoice.queries";
import {
  buildManualInvoicePayload,
  createManualInvoiceSchema,
  type ManualInvoiceFormState,
} from "../../schemas/manual-invoice";
import {
  downloadInvoicePdf,
  proformaPdfData,
  type InvoicePdfBankAccount,
} from "../../utils/invoice-pdf";

interface DownloadProformaButtonProps {
  form: ManualInvoiceFormState;
}

/**
 * Downloads a pro forma invoice from the form as it stands, for a customer who
 * pays later (a company that needs an invoice before it pays). Saves nothing.
 */
export function DownloadProformaButton({ form }: DownloadProformaButtonProps) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    const parsed = createManualInvoiceSchema.safeParse(
      buildManualInvoicePayload(form),
    );
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }

    setBusy(true);
    try {
      let accounts: InvoicePdfBankAccount[];
      try {
        accounts = await queryClient.fetchQuery(paymentBankAccountsQuery());
      } catch (error) {
        console.error("Bank accounts failed", error);
        toast.error("Could not load the bank accounts. Try again.");
        return;
      }
      if (!accounts.length) {
        toast("No active bank account. The PDF asks the customer to write for one.");
      }
      await downloadInvoicePdf(proformaPdfData(parsed.data, accounts, { companyName: form.companyName }));
    } catch (error) {
      console.error("Pro forma PDF failed", error);
      toast.error("Could not make the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleClick}
      disabled={busy}
      aria-busy={busy}
      className="h-12 gap-2 rounded-lg px-6 font-medium"
    >
      <AppIcon icon="solar:download-minimalistic-linear" className="h-4 w-4" />
      {busy ? "Preparing PDF…" : "Download Pro Forma"}
    </Button>
  );
}
