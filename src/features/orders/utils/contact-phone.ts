export type ContactPhoneSource = "profile" | "delivery address" | "billing address";

export interface ContactPhone {
  phone: string;
  source: ContactPhoneSource;
}

interface ContactPhoneCandidates {
  /** `order.customer.phone` (manual orders only). */
  orderCustomerPhone?: string | null;
  /** `Customer.phone` from the customer record. */
  profilePhone?: string | null;
  shippingPhone?: string | null;
  billingPhone?: string | null;
}

/**
 * The number staff should call about an order.
 *
 * `Customer.phone` was never required at online checkout, so it is empty for
 * most gateway customers. The delivery contact number on the order's own
 * address is filled far more often: it was hidden before, which is why orders
 * looked like they had no number. The backend's payment verify uses the same
 * order (profile, shipping, billing).
 */
export function resolveContactPhone(
  candidates: ContactPhoneCandidates,
): ContactPhone | null {
  const ordered: [string | null | undefined, ContactPhoneSource][] = [
    [candidates.orderCustomerPhone, "profile"],
    [candidates.profilePhone, "profile"],
    [candidates.shippingPhone, "delivery address"],
    [candidates.billingPhone, "billing address"],
  ];
  for (const [value, source] of ordered) {
    const phone = value?.trim();
    if (phone) return { phone, source };
  }
  return null;
}
