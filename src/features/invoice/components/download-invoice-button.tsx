"use client";

import { useState } from "react";
import { toast } from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/shared/app-icon";
import {
  downloadInvoicePdf,
  type InvoicePdfData,
} from "../utils/invoice-pdf";

interface DownloadInvoiceButtonProps {
  /** Built on click, so the page does no PDF work until someone asks. */
  getData: () => InvoicePdfData;
}

/** Downloads the customer-facing invoice PDF (`<invoice number>.pdf`). */
export function DownloadInvoiceButton({ getData }: DownloadInvoiceButtonProps) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    try {
      await downloadInvoicePdf(getData());
    } catch (error) {
      console.error("Invoice PDF failed", error);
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
      className="h-10 gap-2 rounded-lg px-5 font-medium"
    >
      <AppIcon
        icon="solar:download-minimalistic-linear"
        className="h-4 w-4"
      />
      {busy ? "Preparing PDF…" : "Download PDF"}
    </Button>
  );
}
