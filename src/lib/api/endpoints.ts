/**
 * API endpoints — ADMIN APP VERSION
 *
 * Customer-only endpoints (auth.google/login/signup, user.*, cart.*,
 * addresses.*, customer-side checkout.*, customer orders.*) live in the
 * main app, not here.
 */

import { publicEnv, serverEnv } from "@/config/env";

// Server reads the full backend URL (validated, server-only); the browser uses
// the same-origin `/api` proxy (ADR-0003). Both sourced from `config/env`.
export const BASE_URL =
  typeof window === "undefined" ? serverEnv().apiBaseUrl : publicEnv.apiBaseUrl;

function endpoint(path: string): string {
  return `${BASE_URL}${path}`;
}

export const API_ENDPOINTS = {
  staffAuth: {
    login: endpoint("/auth/staff/login"),
    refresh: endpoint("/auth/staff/refresh"),
    list: endpoint("/auth/super-admin/staff"),
    onboard: endpoint("/auth/staff/onboard"),
    resetPassword: endpoint("/auth/staff/reset-password"),
    forgotPassword: endpoint("/auth/staff/forgot-password"),
    changePassword: endpoint("/auth/staff/change-password"),
    profile: endpoint("/auth/staff/profile"),
    logout: endpoint("/auth/staff/logout"),
  },
  rbac: {
    permissions: endpoint("/v1/admin/rbac/permissions"),
    roles: endpoint("/v1/admin/rbac/roles"),
    staff: endpoint("/v1/admin/rbac/staff"),
  },
  // Treasure hunts (backend ask 29, `eb45ded`; typed since `3d223e3`). A
  // campaign groups one-product drops, each backed by an ordinary Deal. Staff
  // routes need `huntCampaigns:read`/`:write`. Path params take DB UUIDs, never
  // the human `HUNT-XXXXXXXX`.
  hunts: {
    list: endpoint("/v1/hunt-campaigns"),
    detail: (id: string) => endpoint(`/v1/hunt-campaigns/${id}`),
    huntDeal: (id: string, huntDealId: string) =>
      endpoint(`/v1/hunt-campaigns/${id}/hunt-deals/${huntDealId}`),
    releaseHuntDeal: (id: string, huntDealId: string) =>
      endpoint(`/v1/hunt-campaigns/${id}/hunt-deals/${huntDealId}/release`),
  },
  products: {
    base: endpoint("/v1/products"),
    addVariant: (productId: string) =>
      endpoint(`/v1/products/${productId}/variants`),
    variant: (productId: string, variantId: string) =>
      endpoint(`/v1/products/${productId}/variants/${variantId}`),
    list: endpoint("/v1/products/all"),
    bulk: endpoint("/v1/products/bulk"),
    bulkImages: endpoint("/v1/products/images/bulk-upload"),
    // Multi-select edit / soft-delete across existing products (synchronous
    // updateMany). Bodies take DB `id` UUIDs (`productIds`), not human productId.
    bulkEdit: endpoint("/v1/products/bulk-edit"),
    bulkDelete: endpoint("/v1/products/bulk-delete"),
    bulkDeletePermanent: endpoint("/v1/products/bulk-delete/permanent"),
    // "Price still correct" for 1–200 products (DB ids). Moves priceCheckedAt
    // only; no uploader credit (ask 42).
    priceCheck: endpoint("/v1/products/price-check"),
    featured: endpoint("/v1/products/featured"),
    bySlug: endpoint("/v1/products/slug"),
    categories: endpoint("/v1/products/categories"),
    // One category by DB UUID. The tree at `categories` omits `banners` on
    // every node, so this is the only read that returns a category's gallery.
    category: (categoryId: string) =>
      endpoint(`/v1/products/categories/${categoryId}`),
    // Category banners — the landing-page hero gallery, distinct from the
    // single `imageUrl` thumbnail. No reorder route exists (see ask 20);
    // `sortOrder` is fixed at upload time.
    categoryBanners: (categoryId: string) =>
      endpoint(`/v1/products/categories/${categoryId}/banners`),
    categoryBanner: (categoryId: string, bannerId: string) =>
      endpoint(`/v1/products/categories/${categoryId}/banners/${bannerId}`),
    categoryBannerPrimary: (categoryId: string, bannerId: string) =>
      endpoint(`/v1/products/categories/${categoryId}/banners/${bannerId}/primary`),
    brands: endpoint("/v1/products/brands"),
    // Parts — standalone parts catalog (own CRUD + images + part types).
    parts: {
      base: endpoint("/v1/products/parts"),
      list: endpoint("/v1/products/parts"),
      detail: (partId: string) => endpoint(`/v1/products/parts/${partId}`),
      permanent: (partId: string) =>
        endpoint(`/v1/products/parts/${partId}/permanent`),
      // The products one part is attached to (staff). Backend ask 71 (#383):
      // until it lands, the backend answers 404 "Route not found".
      products: (partId: string) =>
        endpoint(`/v1/products/parts/${partId}/products`),
      images: (partId: string) =>
        endpoint(`/v1/products/parts/${partId}/images`),
      image: (partId: string, imageId: string) =>
        endpoint(`/v1/products/parts/${partId}/images/${imageId}`),
      imagePrimary: (partId: string, imageId: string) =>
        endpoint(`/v1/products/parts/${partId}/images/${imageId}/primary`),
      types: endpoint("/v1/products/parts/part-types"),
      bulk: endpoint("/v1/products/parts/bulk"),
      bulkImages: endpoint("/v1/products/parts/images/bulk-upload"),
      // Multi-select edit / soft-delete across existing parts (synchronous
      // updateMany). Bodies take DB `id` UUIDs (`partIds`), not human partId.
      bulkEdit: endpoint("/v1/products/parts/bulk-edit"),
      bulkDelete: endpoint("/v1/products/parts/bulk-delete"),
      // "Price still correct" for 1–200 parts. Lives under /products/parts,
      // not the /parts path the ask proposed.
      priceCheck: endpoint("/v1/products/parts/price-check"),
      // Backfills every active part into the shared products+parts search
      // index. products.adminSync walks products only and never reaches these.
      adminSync: endpoint("/v1/products/parts/admin/sync"),
      // Markup-rules engine (scope by category/brand/partType).
      markup: {
        rules: endpoint("/v1/products/parts/markup-rules"),
        rule: (id: string) => endpoint(`/v1/products/parts/markup-rules/${id}`),
        preview: endpoint("/v1/products/parts/markup-rules/preview"),
        apply: endpoint("/v1/products/parts/markup-rules/apply"),
        reset: (id: string) =>
          endpoint(`/v1/products/parts/markup-rules/${id}/reset`),
        cancel: (id: string) =>
          endpoint(`/v1/products/parts/markup-rules/${id}/cancel`),
      },
    },
    // Product↔part links (keyed by productId — the "compatible parts" relation).
    productParts: {
      list: (productId: string) => endpoint(`/v1/products/${productId}/parts`),
      bulk: (productId: string) =>
        endpoint(`/v1/products/${productId}/parts/bulk`),
      reorder: (productId: string) =>
        endpoint(`/v1/products/${productId}/parts/reorder`),
      link: (productId: string, partId: string) =>
        endpoint(`/v1/products/${productId}/parts/${partId}`),
    },
    // Search/cache maintenance (require search:admin).
    adminReindex: (id: string) => endpoint(`/v1/products/admin/reindex/${id}`),
    adminSync: endpoint("/v1/products/admin/sync"),
    adminCacheClear: endpoint("/v1/products/admin/cache/clear"),
    // Deals — a named, schedulable group of markup rules spanning products AND
    // parts in one row. Starting one materialises each stored target into the
    // same markup-rule rows `/flash-sales` writes, stamped with the deal's id.
    // All five need `priceMarkup:*`, part targets included.
    deals: {
      list: endpoint("/v1/products/deals"),
      detail: (id: string) => endpoint(`/v1/products/deals/${id}`),
      start: (id: string) => endpoint(`/v1/products/deals/${id}/start`),
      end: (id: string) => endpoint(`/v1/products/deals/${id}/end`),
    },
    pricing: {
      markupRules: endpoint("/v1/products/pricing/markup-rules"),
      markupRule: (id: string) =>
        endpoint(`/v1/products/pricing/markup-rules/${id}`),
      markupPreview: endpoint("/v1/products/pricing/markup-rules/preview"),
      markupApply: endpoint("/v1/products/pricing/markup-rules/apply"),
      // Deactivates the rule and moves its prices to their next rule, or base.
      cancelMarkupRule: (ruleId: string) =>
        endpoint(`/v1/products/pricing/markup-rules/${ruleId}/cancel`),
      // Resets prices to base but leaves the rule active (it will re-apply).
      resetMarkupRule: (ruleId: string) =>
        endpoint(`/v1/products/pricing/markup-rules/${ruleId}/reset`),
      // Resets a category (optionally one brand) to base — no rule required.
      resetCategory: endpoint("/v1/products/pricing/reset-category"),
    },
  },
  chat: {
    // Staff live-chat inbox + internal staff room (Socket.IO for the live path;
    // these REST endpoints seed initial history).
    conversations: endpoint("/v1/chat/conversations"),
    conversation: (id: string) => endpoint(`/v1/chat/conversations/${id}`),
    conversationNotes: (id: string) =>
      endpoint(`/v1/chat/conversations/${id}/notes`),
    // Super-admin reassign — hand a chat to another agent (PATCH, body {staffId}).
    conversationAssign: (id: string) =>
      endpoint(`/v1/chat/conversations/${id}/assign`),
    // AI stop/resume (PATCH, body {aiState: 'OFF' | 'HANDLING'}). Any staff
    // member, does not claim (ticket A5).
    conversationAi: (id: string) => endpoint(`/v1/chat/conversations/${id}/ai`),
    staffRoomHistory: endpoint("/v1/chat/staffroom/history"),
  },
  // Staff-notification feed (ticket A6) — the generic REST surface behind the
  // topbar bell. `staffAuth`/`chat`/`whatsapp` above are per-feature; this one
  // spans every notification type the backend emits (`StaffNotification`).
  staffNotifications: {
    list: endpoint("/v1/staff/notifications"),
    unreadCount: endpoint("/v1/staff/notifications/unread-count"),
    readAll: endpoint("/v1/staff/notifications/read-all"),
    read: (id: string) => endpoint(`/v1/staff/notifications/${id}/read`),
    detail: (id: string) => endpoint(`/v1/staff/notifications/${id}`),
  },
  admin: {
    dashboard: endpoint("/v1/admin/dashboard"),
    dashboardKpis: endpoint("/v1/admin/dashboard/kpis"),
    staffDashboard: (staffId: string) =>
      endpoint(`/v1/staff/${staffId}/dashboard`),
    // SUPER_ADMIN time-series analytics that back the dashboard charts.
    analytics: {
      revenue: endpoint("/v1/admin/analytics/revenue"),
      orders: endpoint("/v1/admin/analytics/orders"),
      products: endpoint("/v1/admin/analytics/products"),
      customers: endpoint("/v1/admin/analytics/customers"),
    },
  },
  adminCheckout: {
    bankAccounts: {
      base: endpoint("/v1/checkout/admin/bank-accounts"),
      fallback: endpoint("/v1/admin/checkout/bank-accounts"),
      id: (id: string) => endpoint(`/v1/checkout/admin/bank-accounts/${id}`),
      fallbackId: (id: string) =>
        endpoint(`/v1/admin/checkout/bank-accounts/${id}`),
      /** Active accounts only, primary first. Public: needs no permission. */
      public: endpoint("/v1/checkout/bank-accounts"),
    },
    stats: {
      base: endpoint("/v1/checkout/admin/stats"),
      fallback: endpoint("/v1/admin/checkout/stats"),
    },
    orders: {
      base: endpoint("/v1/checkout/admin/orders"),
      fallback: endpoint("/v1/admin/checkout/orders"),
      id: (id: string) => endpoint(`/v1/checkout/admin/orders/${id}`),
      fallbackId: (id: string) => endpoint(`/v1/admin/checkout/orders/${id}`),
      validate: (id: string) =>
        endpoint(`/v1/checkout/admin/orders/${id}/validate-payment`),
      fallbackValidate: (id: string) =>
        endpoint(`/v1/admin/checkout/orders/${id}/validate-payment`),
      reject: (id: string) =>
        endpoint(`/v1/checkout/admin/orders/${id}/reject-payment`),
      fallbackReject: (id: string) =>
        endpoint(`/v1/admin/checkout/orders/${id}/reject-payment`),
      status: (id: string) =>
        endpoint(`/v1/checkout/admin/orders/${id}/status`),
      fallbackStatus: (id: string) =>
        endpoint(`/v1/admin/checkout/orders/${id}/status`),
      cancel: (id: string) => endpoint(`/v1/orders/${id}/cancel`),
    },
  },
  // Main order module (`order` — the gateway/online-payment flow, `orders`
  // table). Separate from `adminCheckout` above, which is the legacy manual
  // bank-transfer flow (`manual_orders`). The admin Orders list unifies both.
  // These resolve by the order's DB `id` (formatOrder.id), not `orderNumber`.
  gatewayOrders: {
    list: endpoint("/v1/orders"),
    detail: (id: string) => endpoint(`/v1/orders/${id}`),
    history: (id: string) => endpoint(`/v1/orders/${id}/history`),
    status: (id: string) => endpoint(`/v1/orders/${id}/status`),
    cancel: (id: string) => endpoint(`/v1/orders/${id}/cancel`),
  },
  // Combined orders list — merges gateway (`orders`) and manual (`manual_orders`)
  // into one backend-paginated, filterable list (requires orders:read). Replaces
  // the old client-side merge; normalizes customer + payment status across both.
  allOrders: endpoint("/v1/all-orders"),
  invoice: {
    dashboard: endpoint("/v1/invoice/dashboard"),
    staffWorkload: endpoint("/v1/invoice/staff-workload"),
    list: endpoint("/v1/invoice"),
    pendingReview: endpoint("/v1/invoice/pending-review"),
    rejected: endpoint("/v1/invoice/rejected"),
    generate: (orderId: string) => endpoint(`/v1/invoice/generate/${orderId}`),
    byOrder: (orderId: string) => endpoint(`/v1/invoice/order/${orderId}`),
    byCustomer: (customerId: string) =>
      endpoint(`/v1/invoice/customer/${customerId}`),
    detail: (invoiceId: string) => endpoint(`/v1/invoice/${invoiceId}`),
    refundItems: (invoiceId: string) =>
      endpoint(`/v1/invoice/${invoiceId}/refund-items`),
    claim: (invoiceId: string) => endpoint(`/v1/invoice/${invoiceId}/claim`),
    unclaim: (invoiceId: string) =>
      endpoint(`/v1/invoice/${invoiceId}/unclaim`),
    reassign: (invoiceId: string) =>
      endpoint(`/v1/invoice/${invoiceId}/reassign`),
    submitReview: (invoiceId: string) =>
      endpoint(`/v1/invoice/${invoiceId}/submit-review`),
    refund: (invoiceId: string) => endpoint(`/v1/invoice/${invoiceId}/refund`),
    confirmRefund: (invoiceId: string) =>
      endpoint(`/v1/invoice/${invoiceId}/confirm-refund`),
    manual: {
      base: endpoint("/v1/invoice/manual"),
      detail: (manualInvoiceId: string) =>
        endpoint(`/v1/invoice/manual/${manualInvoiceId}`),
      cancel: (manualInvoiceId: string) =>
        endpoint(`/v1/invoice/manual/${manualInvoiceId}/cancel`),
      markPaid: (manualInvoiceId: string) =>
        endpoint(`/v1/invoice/manual/${manualInvoiceId}/mark-paid`),
    },
  },
  customerMgt: {
    base: endpoint("/v1/admin/customers"),
    detail: (id: string) => endpoint(`/v1/admin/customers/${id}`),
    analytics: endpoint("/v1/admin/analytics/customers"),
  },
  // Pre-orders — customer requests for stock we don't hold yet. All three
  // routes sit under the consolidated admin dashboard router, which is
  // SUPER_ADMIN-gated wholesale (`router.use(authenticate, requireStaff,
  // requireRole('SUPER_ADMIN'))`), so there is no RBAC permission group to
  // gate on — the nav item uses `superAdminOnly` instead.
  //
  // `detail` and `status` take the row's internal UUID (`id`), NOT the
  // human `PRE-…` reference (`preorderId`). The reference is the customer's
  // handle on the record; the UUID is ours.
  //
  // ⚠️ `status` is live but undocumented in the OpenAPI spec — see
  // BACKEND-ASKS.md item 8. It is real (probed: 401 unauthenticated, not 404).
  preorders: {
    base: endpoint("/v1/admin/preorders"),
    detail: (id: string) => endpoint(`/v1/admin/preorders/${id}`),
    status: (id: string) => endpoint(`/v1/admin/preorders/${id}/status`),
    paymentTerms: (id: string) =>
      endpoint(`/v1/admin/preorders/${id}/payment-terms`),
    revisePaymentTerms: (id: string) =>
      endpoint(`/v1/admin/preorders/${id}/payment-terms/revise`),
    requestBalance: (id: string) =>
      endpoint(`/v1/admin/preorders/${id}/balance/request-new`),
    cancel: (id: string) => endpoint(`/v1/admin/preorders/${id}/cancel`),
    markRefunded: (refundId: string) =>
      endpoint(`/v1/admin/preorders/refunds/${refundId}/mark-refunded`),
    extendPaymentDeadline: (requestId: string) =>
      endpoint(`/v1/admin/preorders/payment-requests/${requestId}/extend`),
    collectPayment: (requestId: string) =>
      endpoint(`/v1/admin/preorders/payment-requests/${requestId}/collect`),
    paymentHistory: (id: string) =>
      endpoint(`/v1/admin/preorders/${id}/payment-history`),
    paymentRequestReview: (requestId: string) =>
      endpoint(`/v1/admin/preorders/payment-requests/${requestId}/review`),
    paymentRequestApprove: (requestId: string) =>
      endpoint(`/v1/admin/preorders/payment-requests/${requestId}/approve`),
    paymentRequestReject: (requestId: string) =>
      endpoint(`/v1/admin/preorders/payment-requests/${requestId}/reject`),
  },
  // Coupons — customer-facing discount codes. Same consolidated admin router
  // as pre-orders above, so the same blanket SUPER_ADMIN role gate applies and
  // the nav item uses `superAdminOnly` rather than an RBAC group.
  //
  // `detail` (`GET /admin/coupons/{id}`) landed in backend `b2661a1`. Before
  // that a single coupon could only be reached by listing and filtering, which
  // is why the edit route was keyed on the coupon's `code` — that history is
  // still live in `couponService.findByCode`, kept so old shared links resolve.
  //
  // `detail` and `update` both take the row's internal UUID (`id`), not the
  // human `CPN-…` (`couponId`) and not the customer-facing `code`.
  coupons: {
    base: endpoint("/v1/admin/coupons"),
    detail: (id: string) => endpoint(`/v1/admin/coupons/${id}`),
    update: (id: string) => endpoint(`/v1/admin/coupons/${id}`),
  },
  // Upload analytics + per-staff daily upload targets.
  analytics: {
    uploaders: endpoint("/v1/analytics/uploaders"),
    uploaderUpdates: (staffId: string) =>
      endpoint(`/v1/analytics/uploaders/${staffId}/updates`),
    targets: endpoint("/v1/analytics/targets"),
    target: (staffId: string) => endpoint(`/v1/analytics/targets/${staffId}`),
    adSpend: endpoint("/v1/analytics/ad-spend"),
    adSpendEntry: (id: string) => endpoint(`/v1/analytics/ad-spend/${id}`),
    rewards: {
      base: endpoint("/v1/analytics/rewards"),
      rate: endpoint("/v1/analytics/rewards/rate"),
      months: endpoint("/v1/analytics/rewards/months"),
      me: endpoint("/v1/analytics/rewards/me"),
      staff: (staffId: string) =>
        endpoint(`/v1/analytics/rewards/staff/${staffId}`),
      adjustment: (id: string) =>
        endpoint(`/v1/analytics/rewards/statements/${id}/adjustment`),
      paid: (id: string) =>
        endpoint(`/v1/analytics/rewards/statements/${id}/paid`),
    },
  },
  // Store tax: the global setting (master switch + fallback rate) plus scoped
  // product/part tax rules. Rule endpoints resolve by the rule's DB `id` (UUID),
  // not the human `TAX-XXXXXXXX`. All writes require `tax:manage`.
  // Checkout policy registry. `current` is public; the other two are staff and
  // need `policy:versions:read` / `policy:versions:write`. Publishing a version
  // supersedes the previous one atomically — there is no update or delete, by
  // design, because an archived version is what a past order's consent points
  // at.
  policy: {
    current: endpoint("/v1/policy/current"),
    versions: endpoint("/v1/policy/versions"),
  },
  // Dollar pricing (FX, ask 45). Reads and `preview` need `products:read`;
  // everything that changes a rate, a setting or a link is SUPER_ADMIN only.
  fx: {
    status: endpoint("/v1/pricing/fx"),
    settings: endpoint("/v1/pricing/fx/settings"),
    check: endpoint("/v1/pricing/fx/check"),
    preview: endpoint("/v1/pricing/fx/preview"),
    apply: endpoint("/v1/pricing/fx/apply"),
    liveRate: endpoint("/v1/pricing/fx/live-rate"),
    applyScoped: endpoint("/v1/pricing/fx/apply-scoped"),
    rollback: endpoint("/v1/pricing/fx/rollback"),
    approve: (logId: string) => endpoint(`/v1/pricing/fx/logs/${logId}/approve`),
    reject: (logId: string) => endpoint(`/v1/pricing/fx/logs/${logId}/reject`),
    history: endpoint("/v1/pricing/fx/history"),
    link: endpoint("/v1/pricing/fx/link"),
    standingLinks: endpoint("/v1/pricing/fx/standing-links"),
    standingLink: (id: string) =>
      endpoint(`/v1/pricing/fx/standing-links/${id}`),
  },
  tax: {
    setting: endpoint("/v1/tax"),
    rules: endpoint("/v1/tax/rules"),
    rule: (id: string) => endpoint(`/v1/tax/rules/${id}`),
    partRules: endpoint("/v1/tax/part-rules"),
    partRule: (id: string) => endpoint(`/v1/tax/part-rules/${id}`),
  },
  // Promotions — content-creator-managed homepage banner carousel (Socials
  // nav route). `promotions:write` covers create/update/slides, `:publish`
  // covers publish/archive, `:delete` covers the delete endpoint.
  promotions: {
    base: endpoint("/v1/promotions"),
    detail: (id: string) => endpoint(`/v1/promotions/${id}`),
    publish: (id: string) => endpoint(`/v1/promotions/${id}/publish`),
    archive: (id: string) => endpoint(`/v1/promotions/${id}/archive`),
    slides: (id: string) => endpoint(`/v1/promotions/${id}/slides`),
    slide: (id: string, slideId: string) =>
      endpoint(`/v1/promotions/${id}/slides/${slideId}`),
    // Bulk placement+position write, one transaction. Note it sits ABOVE the
    // `/:id` detail route on the backend, so "reorder" is a reserved id.
    reorder: endpoint("/v1/promotions/reorder"),
  },
  // Sales notification recipients — the admin-managed list the "new sale" email
  // is sent to (fired from the backend's onPaymentSuccess). All five routes
  // require `salesNotifications:manage`, seeded into the admin role. Note the
  // `/emails` sub-path: the module base is `/v1/sales-notifications` and the
  // recipient collection hangs off it, so ids resolve at `/emails/:id`.
  salesNotifications: {
    emails: endpoint("/v1/sales-notifications/emails"),
    email: (id: string) => endpoint(`/v1/sales-notifications/emails/${id}`),
  },
  // Monitor — request/error/anomaly log viewer over the backend's own Mongo
  // logging DB. Every route requires SUPER_ADMIN (backend-enforced, not an
  // RBAC permission group — same reasoning as `payments`), and 503s if that
  // Mongo connection is down, independent of the primary DB's health.
  monitor: {
    requests: endpoint("/v1/monitor/requests"),
    request: (requestId: string) =>
      endpoint(`/v1/monitor/requests/${requestId}`),
    stats: endpoint("/v1/monitor/stats"),
    errors: endpoint("/v1/monitor/errors"),
    slow: endpoint("/v1/monitor/slow"),
    anomalies: endpoint("/v1/monitor/anomalies"),
  },
  // WhatsApp inbox — a module parallel to live chat, never shared with it: its
  // own presence pool, queue, and socket events. Path `:id` is the
  // conversation's DB UUID, not the human `conversationId`.
  whatsapp: {
    conversations: endpoint("/v1/whatsapp/conversations"),
    // Declared before `conversation(id)` on the backend so "queue" isn't
    // captured as an id — keep the same mental order here.
    queue: endpoint("/v1/whatsapp/conversations/queue"),
    conversation: (id: string) => endpoint(`/v1/whatsapp/conversations/${id}`),
    messages: (id: string) =>
      endpoint(`/v1/whatsapp/conversations/${id}/messages`),
    assignSelf: (id: string) =>
      endpoint(`/v1/whatsapp/conversations/${id}/assign-self`),
    // SUPER_ADMIN reassign (PATCH, body {staffId}) — the only way an
    // already-owned conversation changes hands.
    assign: (id: string) => endpoint(`/v1/whatsapp/conversations/${id}/assign`),
    resolve: (id: string) =>
      endpoint(`/v1/whatsapp/conversations/${id}/resolve`),
    // AI stop/resume (PATCH, body {aiState: 'OFF' | 'HANDLING'}). Any staff
    // member, does not claim (ticket A5).
    conversationAi: (id: string) =>
      endpoint(`/v1/whatsapp/conversations/${id}/ai`),
    presenceOnline: endpoint("/v1/whatsapp/presence/online"),
    presenceOffline: endpoint("/v1/whatsapp/presence/offline"),
    presenceHeartbeat: endpoint("/v1/whatsapp/presence/heartbeat"),
    presenceMe: endpoint("/v1/whatsapp/presence/me"),
  },
  // Payment reliability + admin transactions surface (PAYMENTS-BACKEND-CONTRACT.md,
  // all 7 asks landed 2026-07-31 per BACKEND-CONTRACT-DELTA). `/admin/transactions*`
  // requires SUPER_ADMIN; the `/payments/*` reads are staff-level and the
  // mutations (replay, webhook register/resend, refund) are SUPER_ADMIN — see
  // `lib/auth/permissions.ts`'s `superAdminOnly` nav gate, which covers the whole
  // section rather than splitting it (contract delta §5.2).
  adminTransactions: {
    list: endpoint("/v1/admin/transactions"),
    detail: (paymentId: string) =>
      endpoint(`/v1/admin/transactions/${paymentId}`),
  },
  payments: {
    // Double-submit CSRF token for state-changing `/payments/*` calls (the
    // domainGuard/CSRF stack wraps the whole payments router, not just the
    // public checkout endpoints — see the customer app's payments.service.ts
    // for the pattern this mirrors). Requires the app to run over HTTPS
    // (`npm run dev:https` locally) since the paired cookie is `Secure`.
    csrfToken: endpoint("/v1/payments/csrf-token"),
    dlq: endpoint("/v1/payments/dlq"),
    dlqReplay: (id: string) => endpoint(`/v1/payments/dlq/${id}/replay`),
    refund: endpoint("/v1/payments/refund"),
    circuitHealth: endpoint("/v1/payments/health/circuit"),
    midenWebhooks: endpoint("/v1/payments/miden/webhooks"),
    midenWebhooksResend: endpoint("/v1/payments/miden/webhooks/resend"),
    midenLookup: (reference: string) =>
      endpoint(`/v1/payments/miden/lookup/${reference}`),
  },
} as const;
