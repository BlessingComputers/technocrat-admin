import type { Metadata } from "next";

import { DealCopyView, DealFormView } from "@/features/deals";

export const metadata: Metadata = {
  title: "New deal",
};

/**
 * Create a deal. A route rather than a dialog because the target builder runs
 * to a hundred rows, and because a long form deserves its own URL.
 *
 * `?from=<id>` is "Run again": the form opens filled from that deal (usually an
 * ENDED one, which the backend will not edit or restart) and saves a new draft.
 *
 * The view gates itself on `discounts:write` (or `priceMarkup:write`) and explains itself rather than
 * bouncing, so a deep link from someone without it still reads.
 */
export default async function NewDealPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  const sourceId = Array.isArray(from) ? from[0] : from;
  return sourceId ? <DealCopyView sourceId={sourceId} /> : <DealFormView />;
}
