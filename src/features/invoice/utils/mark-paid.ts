import type { MarkManualInvoicePaidInput } from "../schemas/manual-invoice";

/**
 * The "Mark as paid" form (manual invoices, backend ask 69). The page holds
 * the payment date as a `<input type="date">` value; these helpers turn it
 * into the `paidAt` the backend takes.
 */

export interface MarkPaidFormState {
  paymentMethod: string;
  paymentReference: string;
  /** `YYYY-MM-DD` in the staff member's own time zone. */
  paidOn: string;
}

/** `YYYY-MM-DD` for a date input, in local time (not UTC). */
export function localDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function emptyMarkPaidForm(now: Date = new Date()): MarkPaidFormState {
  return { paymentMethod: "", paymentReference: "", paidOn: localDateInputValue(now) };
}

export type MarkPaidPayloadResult =
  | { ok: true; payload: MarkManualInvoicePaidInput }
  | { ok: false; error: string };

/**
 * Builds the request body, or says what is wrong.
 *
 * - Today (or no date): `paidAt` is left out, so the server stamps the real
 *   time of the click.
 * - An earlier day: noon local time on that day. Noon keeps the day the same
 *   in any time zone a few hours away, and is never in the future.
 * - A later day: refused, as the server would (400).
 */
export function buildMarkPaidPayload(
  form: MarkPaidFormState,
  now: Date = new Date(),
): MarkPaidPayloadResult {
  const paymentMethod = form.paymentMethod.trim();
  if (!paymentMethod) return { ok: false, error: "Choose how the customer paid" };

  const paymentReference = form.paymentReference.trim();
  const base: MarkManualInvoicePaidInput = {
    paymentMethod,
    ...(paymentReference ? { paymentReference } : {}),
  };

  const today = localDateInputValue(now);
  const day = form.paidOn.trim();
  if (!day || day === today) return { ok: true, payload: base };

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return { ok: false, error: "Enter a valid payment date" };
  if (day > today) {
    return { ok: false, error: "The payment date cannot be in the future" };
  }

  const [, y, m, d] = match;
  const paidAt = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0, 0);
  if (Number.isNaN(paidAt.getTime()) || localDateInputValue(paidAt) !== day) {
    return { ok: false, error: "Enter a valid payment date" };
  }
  return { ok: true, payload: { ...base, paidAt: paidAt.toISOString() } };
}
