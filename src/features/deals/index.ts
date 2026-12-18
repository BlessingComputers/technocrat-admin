// Public API of the deals feature.
// Export ONLY what routes or other layers need. Everything else stays internal.

// `/pricing/deals` (and `?deal=<id>`): grouped list and the selected deal.
export { DealsWorkspace } from "./components/deals-workspace";

// `/pricing/deals/new`: create a draft.
export { DealFormView } from "./components/deal-form-view";

// `/pricing/deals/[id]/edit`: edit a draft or a running deal.
// `/pricing/deals/new?from=<id>`: run a deal again as a new draft.
export { DealCopyView, DealEditView } from "./components/deal-edit-view";
