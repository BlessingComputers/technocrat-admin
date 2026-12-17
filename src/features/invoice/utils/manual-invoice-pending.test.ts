import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/error";
import {
  EMPTY_MANUAL_INVOICE_FORM,
  buildManualInvoicePayload,
  createManualInvoiceSchema,
  markManualInvoicePaidSchema,
  type ManualInvoiceFormState,
} from "../schemas/manual-invoice";
import { manualInvoicePdfData, manualStatusLabel } from "./invoice-pdf";
import {
  manualInvoiceStatusMeta,
  markPaidErrorMessage,
} from "./invoice-utils";
import { buildMarkPaidPayload, localDateInputValue } from "./mark-paid";

const form = (over: Partial<ManualInvoiceFormState>): ManualInvoiceFormState => ({
  ...EMPTY_MANUAL_INVOICE_FORM,
  firstName: "Ada",
  lastName: "Obi",
  lineItems: [
    { productName: "HP 250 G9", variantName: "", sku: "", quantity: 1, unitPrice: 450000 },
  ],
  ...over,
});

describe("buildManualInvoicePayload: payment status (ask 69)", () => {
  it("sends PAID with the payment method by default", () => {
    const payload = buildManualInvoicePayload(form({ paymentReference: "POS-1" }));
    expect(payload.status).toBe("PAID");
    expect(payload.paymentMethod).toBe("Cash");
    expect(payload.paymentReference).toBe("POS-1");
    expect(createManualInvoiceSchema.safeParse(payload).success).toBe(true);
  });

  it("sends PENDING without the method and reference the form still holds", () => {
    const payload = buildManualInvoicePayload(
      form({ status: "PENDING", paymentMethod: "POS", paymentReference: "POS-1" }),
    );
    expect(payload.status).toBe("PENDING");
    expect(payload).not.toHaveProperty("paymentMethod");
    expect(payload).not.toHaveProperty("paymentReference");
    expect(createManualInvoiceSchema.safeParse(payload).success).toBe(true);
  });

  it("refuses a PAID invoice with no payment method", () => {
    const payload = buildManualInvoicePayload(form({ paymentMethod: " " }));
    const parsed = createManualInvoiceSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Payment method is required");
  });
});

describe("company name (ask 70)", () => {
  it("sends the trimmed company and leaves out a blank one", () => {
    const withCompany = buildManualInvoicePayload(form({ companyName: "  Acme Ltd " }));
    expect(withCompany.customer.companyName).toBe("Acme Ltd");
    expect(createManualInvoiceSchema.safeParse(withCompany).data?.customer.companyName).toBe(
      "Acme Ltd",
    );
    const blank = buildManualInvoicePayload(form({ companyName: "  " }));
    expect(blank.customer).not.toHaveProperty("companyName");
  });

  it("refuses a company name over 200 characters", () => {
    const payload = buildManualInvoicePayload(form({ companyName: "A".repeat(201) }));
    expect(createManualInvoiceSchema.safeParse(payload).success).toBe(false);
  });

  it("prints the company on the PDF from the snapshot, then the list field", () => {
    const base = {
      manualInvoiceId: "MINV-1",
      invoiceNumber: "MINV-2026-000001",
      status: "PAID",
      totalAmount: 100,
      subtotalAmount: 100,
      taxRate: 0,
      taxAmount: 0,
      shippingCost: 0,
      lineItems: [],
      createdAt: "2026-12-17T10:00:00.000Z",
    };
    expect(
      manualInvoicePdfData({
        ...base,
        customerSnapshot: { firstName: "Ada", lastName: "Obi", companyName: "Acme Ltd" },
      }).customer.company,
    ).toBe("Acme Ltd");
    expect(
      manualInvoicePdfData({ ...base, customerName: "Ada Obi", companyName: "Beta Plc" }).customer
        .company,
    ).toBe("Beta Plc");
    expect(
      manualInvoicePdfData({
        ...base,
        customerSnapshot: { firstName: "Ada", lastName: "Obi", companyName: null },
      }).customer.company,
    ).toBeUndefined();
  });
});

describe("buildMarkPaidPayload", () => {
  // 2026-12-16 15:30 local time.
  const now = new Date(2026, 11, 16, 15, 30);

  it("needs a payment method", () => {
    const r = buildMarkPaidPayload(
      { paymentMethod: "", paymentReference: "", paidOn: "2026-12-16" },
      now,
    );
    expect(r.ok).toBe(false);
  });

  it("leaves paidAt out for today, so the server stamps the real time", () => {
    const r = buildMarkPaidPayload(
      { paymentMethod: "Bank Transfer", paymentReference: " TRF-9 ", paidOn: "2026-12-16" },
      now,
    );
    expect(r).toEqual({
      ok: true,
      payload: { paymentMethod: "Bank Transfer", paymentReference: "TRF-9" },
    });
  });

  it("sends noon local time for an earlier day", () => {
    const r = buildMarkPaidPayload(
      { paymentMethod: "POS", paymentReference: "", paidOn: "2026-12-14" },
      now,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const paidAt = new Date(r.payload.paidAt!);
    expect(localDateInputValue(paidAt)).toBe("2026-12-14");
    expect(paidAt.getHours()).toBe(12);
    expect(r.payload).not.toHaveProperty("paymentReference");
    expect(markManualInvoicePaidSchema.safeParse(r.payload).success).toBe(true);
  });

  it("refuses a future day and an impossible date", () => {
    for (const paidOn of ["2026-12-17", "2026-02-30", "16/12/2026"]) {
      const r = buildMarkPaidPayload(
        { paymentMethod: "Cash", paymentReference: "", paidOn },
        now,
      );
      expect(r.ok, paidOn).toBe(false);
    }
  });
});

describe("manual invoice status labels", () => {
  it("never calls a PENDING invoice paid", () => {
    expect(manualStatusLabel("PENDING")).toBe("Unpaid");
    expect(manualStatusLabel("PAID")).toBe("Paid");
    expect(manualStatusLabel("CANCELLED")).toBe("Cancelled");
    expect(manualInvoiceStatusMeta("PENDING").label).toBe("Unpaid");
    expect(manualInvoiceStatusMeta("PENDING").tone).toBe("warning");
  });
});

describe("markPaidErrorMessage", () => {
  it("names the two 409 codes and leaves everything else alone", () => {
    expect(
      markPaidErrorMessage(new ApiError("x", 409, { code: "ALREADY_PAID" })),
    ).toMatch(/already marked as paid/);
    expect(
      markPaidErrorMessage(new ApiError("x", 409, { code: "INVOICE_CANCELLED" })),
    ).toMatch(/cancelled/);
    expect(markPaidErrorMessage(new ApiError("x", 400, { code: "ALREADY_PAID" }))).toBeNull();
    expect(markPaidErrorMessage(new Error("x"))).toBeNull();
  });
});
