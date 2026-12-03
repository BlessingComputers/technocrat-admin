import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppIcon } from "@/components/shared/app-icon";

/**
 * Shown before staff turn tax on (store switch or a rule). A warning, not a
 * block: the product page and the Google Merchant feed show the pre-tax price,
 * so charging tax at checkout makes Google's price wrong until both include it.
 * See docs/specs/2026-11-18-google-merchant-feed-design.md section 8.
 */
export function TaxGooglePriceWarning({ subject }: { subject: string }) {
  return (
    <Alert className="border-warning/30 bg-warning/10">
      <AppIcon
        icon="solar:danger-triangle-linear"
        className="size-4 text-warning-ink"
      />
      <AlertTitle className="text-sm font-semibold">
        Customers will pay more at checkout
      </AlertTitle>
      <AlertDescription className="text-xs text-muted-foreground">
        {subject} adds tax at checkout, so customers pay more than the price on
        the product page. Google Shopping keeps showing the old price until the
        product page and the Google feed include tax. Ask the web team to
        update them before you turn tax on.
      </AlertDescription>
    </Alert>
  );
}
