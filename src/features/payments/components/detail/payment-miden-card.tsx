"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppIcon } from "@/components/shared/app-icon";
import {
  useLookupMidenTransaction,
  useResendMidenWebhook,
} from "../../api/payments.queries";
import type { AdminTransactionDetail } from "../../types/payments";

interface PaymentMidenCardProps {
  payment: AdminTransactionDetail;
}

/**
 * Diagnostic tools for a stuck payment: look up its state directly on Miden
 * (bypasses this app's DB entirely), and force a webhook resend once you have
 * Miden's own transactionReference from the lookup result
 * (PAYMENTS-BACKEND-CONTRACT.md §2 — `miden/lookup` and `miden/webhooks/resend`).
 */
export function PaymentMidenCard({ payment }: PaymentMidenCardProps) {
  const [reference, setReference] = useState(
    payment.providerReference || "",
  );
  const [transactionReferences, setTransactionReferences] = useState("");
  const lookup = useLookupMidenTransaction();
  const resend = useResendMidenWebhook();

  const parsedReferences = transactionReferences
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // The lookup result carries Miden's own transactionReference at
  // rawResponse.transactionReference: prefill resend with it.
  const runLookup = () =>
    lookup.mutate(reference, {
      onSuccess: (data) => {
        const raw = data.rawResponse as
          { transactionReference?: unknown } | undefined;
        if (typeof raw?.transactionReference === "string") {
          setTransactionReferences(raw.transactionReference);
        }
      },
    });

  return (
    <Card className="p-6 space-y-5">
      <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
        <AppIcon icon="solar:radar-linear" className="w-4 h-4 text-primary-ink" />
        Miden Tools
      </h3>

      <div className="space-y-2">
        <Label className="text-xs font-medium text-muted-foreground ml-1">
          Live lookup by reference
        </Label>
        <div className="flex gap-2">
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="MDN-... providerReference or Miden's own reference"
            className="rounded-lg bg-muted/50 border-border font-mono text-xs"
          />
          <Button
            variant="outline"
            disabled={!reference || lookup.isPending}
            onClick={runLookup}
            className="shrink-0"
          >
            {lookup.isPending ? "Looking up..." : "Lookup"}
          </Button>
        </div>
        {lookup.data && (
          <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted/50 p-3 text-xs font-mono text-foreground">
            {JSON.stringify(lookup.data, null, 2)}
          </pre>
        )}
      </div>

      <div className="border-t border-border/60 pt-5 space-y-2">
        <Label className="text-xs font-medium text-muted-foreground ml-1">
          Resend webhook (Miden transaction reference, comma-separated)
        </Label>
        <div className="flex gap-2">
          <Input
            value={transactionReferences}
            onChange={(e) => setTransactionReferences(e.target.value)}
            placeholder="20261130e256beef..., 20261129a1b2..."
            className="rounded-lg bg-muted/50 border-border font-mono text-xs"
          />
          <Button
            variant="outline"
            disabled={parsedReferences.length === 0 || resend.isPending}
            onClick={() => resend.mutate(parsedReferences)}
            className="shrink-0"
          >
            {resend.isPending ? "Sending..." : "Resend"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Safe to call twice for the same transaction (deduped on delivery). Use
          Miden&apos;s own <code>transactionReference</code>; a lookup fills it
          in. Not this app&apos;s MDN-... provider reference.
        </p>
      </div>
    </Card>
  );
}
