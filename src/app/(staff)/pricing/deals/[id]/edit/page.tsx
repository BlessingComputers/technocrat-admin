import type { Metadata } from "next";

import { DealEditView } from "@/features/deals";

export const metadata: Metadata = {
  title: "Edit deal",
};

/**
 * Edit a draft deal. The view loads the deal and refuses anything that has
 * already started, so a stale link to a running deal explains itself.
 */
export default async function EditDealPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DealEditView dealId={id} />;
}
