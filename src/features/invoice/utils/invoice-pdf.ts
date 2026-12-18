/**
 * Invoice PDF: maps an order invoice or a manual invoice into one printable
 * shape, then lays it out with jsPDF + jspdf-autotable (loaded on demand).
 *
 * The PDF is for the customer, so it leaves out what only staff should see:
 * the invoice type (in house / outsourced), the `INV-OUT-` invoice id, review
 * states, notes and who issued it. It prints the sequential `invoiceNumber`.
 *
 * A pro forma invoice (`proformaPdfData`) uses the same layout, built from the
 * create form before any payment, with a validity date and bank details.
 *
 * Text is set in Outfit, the admin's font, from public/fonts/invoice/. Those
 * are static 400 and 600 cuts of the Google Fonts variable file with a naira
 * sign (U+20A6) added: Outfit ships without one, and jsPDF cannot fall back to
 * another font for a single glyph. Characters outside Outfit's Latin set print
 * blank.
 */
import type { jsPDF } from "jspdf";
import type { CellHookData } from "jspdf-autotable";
import { INVOICE_ISSUER, type InvoiceIssuer } from "@/config/invoice-issuer";
import { formatMoney } from "@/lib/utils/format";
import { downloadBlob } from "@/lib/utils/export-rows";
import type {
  Invoice,
  InvoiceAddress,
  InvoiceStatus,
  ManualInvoice,
} from "../types/invoice";
import type { CreateManualInvoiceInput } from "../schemas/manual-invoice";

export interface InvoicePdfItem {
  name: string;
  variant?: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface InvoicePdfBankAccount {
  bankName: string;
  accountName: string;
  accountNumber: string;
}

export interface InvoicePdfData {
  /** "proforma" prints the pro forma title, validity and transfer details. */
  kind?: "invoice" | "proforma";
  invoiceNumber: string;
  issuedAt: string;
  /** Pro forma only: the last day the prices hold. */
  validUntil?: string;
  /** Pro forma only: where the customer pays. */
  bankAccounts?: InvoicePdfBankAccount[];
  statusLabel: string;
  /** Short order reference; left off when only an internal UUID exists. */
  orderRef?: string;
  currency: string;
  customer: {
    /** The buying company, printed first. Manual invoices and pro formas only. */
    company?: string;
    name: string;
    phone?: string;
    email?: string;
    addressLines: string[];
  };
  payment?: { method?: string; reference?: string };
  items: InvoicePdfItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  taxRate?: number;
  tax: number;
  total: number;
}

// ── Mapping ────────────────────────────────────────────────────

/** Customer-facing status. Review outcomes stay internal; refunds are their own record. */
const STATUS_LABEL: Record<InvoiceStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Unpaid",
  PAID: "Paid",
  APPROVED: "Paid",
  PARTIALLY_APPROVED: "Paid",
  REJECTED: "Paid",
  CANCELLED: "Cancelled",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function shortRef(...candidates: (string | null | undefined)[]): string | undefined {
  return candidates.find((c) => c && !UUID.test(c)) ?? undefined;
}

function fullName(c?: { firstName?: string; lastName?: string } | null): string {
  return `${c?.firstName ?? ""} ${c?.lastName ?? ""}`.trim();
}

function addressLines(a?: InvoiceAddress | string | null): string[] {
  if (!a) return [];
  if (typeof a === "string") return a.trim() ? [a.trim()] : [];
  return [
    [a.addressLine1, a.addressLine2].filter(Boolean).join(", "),
    [a.city, a.state, a.country].filter(Boolean).join(", "),
  ].filter(Boolean);
}

const positive = (n?: number | null) => (n && n > 0 ? n : 0);

export function invoicePdfData(invoice: Invoice): InvoicePdfData {
  const customer = invoice.customerSnapshot ?? invoice.customer ?? null;
  return {
    invoiceNumber: invoice.invoiceNumber || invoice.invoiceId,
    issuedAt: invoice.issuedAt ?? invoice.createdAt,
    statusLabel: STATUS_LABEL[invoice.status] ?? "Issued",
    orderRef: shortRef(invoice.orderId),
    currency: invoice.currency || "NGN",
    customer: {
      name: fullName(customer) || "Customer",
      phone: customer?.phone ?? undefined,
      email: customer?.email ?? undefined,
      addressLines: addressLines(invoice.billingAddress ?? customer?.address),
    },
    items: invoice.lineItems.map((item) => ({
      name: item.productName,
      variant: item.variantName || undefined,
      sku: item.sku || undefined,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.totalPrice ?? item.quantity * item.unitPrice,
    })),
    subtotal: invoice.subtotalAmount,
    discount: positive(invoice.discountAmount),
    shipping: positive(invoice.shippingCost),
    taxRate: invoice.taxRate || undefined,
    tax: positive(invoice.taxAmount),
    total: invoice.totalAmount,
  };
}

/** A PENDING manual invoice is not paid yet, so it must never print "Paid". */
export function manualStatusLabel(status: string): string {
  if (status === "CANCELLED") return "Cancelled";
  if (status === "PENDING") return "Unpaid";
  return "Paid";
}

export function manualInvoicePdfData(invoice: ManualInvoice): InvoicePdfData {
  const customer = invoice.customerSnapshot ?? invoice.customer ?? null;
  return {
    invoiceNumber: invoice.invoiceNumber || invoice.manualInvoiceId,
    issuedAt: invoice.createdAt,
    statusLabel: manualStatusLabel(invoice.status),
    orderRef: shortRef(invoice.orderNumber, invoice.orderId),
    currency: invoice.currency || "NGN",
    customer: {
      company: customer?.companyName || invoice.companyName || undefined,
      name: fullName(customer) || invoice.customerName || "Customer",
      phone: customer?.phone ?? invoice.customerPhone ?? undefined,
      email: customer?.email ?? invoice.customerEmail ?? undefined,
      addressLines: addressLines(
        customer?.address ?? invoice.billingAddress ?? invoice.customerAddress,
      ),
    },
    payment: {
      method: invoice.paymentMethod || undefined,
      reference: invoice.paymentReference || undefined,
    },
    items: invoice.lineItems.map((item) => ({
      name: item.productName,
      variant: item.variantName || undefined,
      sku: item.sku || undefined,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.totalPrice ?? item.quantity * item.unitPrice,
    })),
    subtotal: invoice.subtotalAmount,
    discount: positive(invoice.discountAmount),
    shipping: positive(invoice.shippingCost),
    taxRate: invoice.taxRate || undefined,
    tax: positive(invoice.taxAmount),
    total: invoice.totalAmount,
  };
}

/** Days a pro forma invoice's prices hold. */
export const PROFORMA_VALID_DAYS = 7;

const round2 = (n: number) => Math.round(n * 100) / 100;
const pad2 = (n: number) => String(n).padStart(2, "0");

/** `PF-YYYYMMDD-HHMM`, from the local time it was made. Not a backend number. */
export function proformaNumber(at: Date): string {
  const date = `${at.getFullYear()}${pad2(at.getMonth() + 1)}${pad2(at.getDate())}`;
  return `PF-${date}-${pad2(at.getHours())}${pad2(at.getMinutes())}`;
}

/**
 * A pro forma invoice from the create form, before any payment. Nothing is
 * saved: the backend only records manual invoices that are already paid, so
 * staff create the real invoice when the money arrives. Totals follow the
 * backend's manual-invoice math (2-decimal rounding, no discount).
 */
export function proformaPdfData(
  input: CreateManualInvoiceInput,
  bankAccounts: InvoicePdfBankAccount[],
  { companyName, at = new Date() }: { companyName?: string; at?: Date } = {},
): InvoicePdfData {
  const items = input.lineItems.map((item) => ({
    name: item.productName,
    variant: item.variantName || undefined,
    sku: item.sku || undefined,
    quantity: item.quantity,
    unitPrice: round2(item.unitPrice),
    total: round2(item.quantity * item.unitPrice),
  }));
  const subtotal = round2(items.reduce((sum, item) => sum + item.total, 0));
  const taxRate = input.taxRate ?? 0;
  const tax = round2((subtotal * taxRate) / 100);
  const shipping = round2(input.shippingCost ?? 0);
  const validUntil = new Date(at);
  validUntil.setDate(validUntil.getDate() + PROFORMA_VALID_DAYS);

  return {
    kind: "proforma",
    invoiceNumber: proformaNumber(at),
    issuedAt: at.toISOString(),
    validUntil: validUntil.toISOString(),
    bankAccounts,
    statusLabel: "Awaiting payment",
    currency: input.currency || "NGN",
    customer: {
      company: companyName?.trim() || undefined,
      name: fullName(input.customer) || "Customer",
      phone: input.customer.phone,
      email: input.customer.email,
      addressLines: addressLines(input.customer.address),
    },
    items,
    subtotal,
    discount: 0,
    shipping,
    taxRate: taxRate || undefined,
    tax,
    total: round2(subtotal + tax + shipping),
  };
}

// ── Assets ─────────────────────────────────────────────────────

const FONT = "Outfit";
const FONT_FILES = {
  normal: "/fonts/invoice/outfit-regular.ttf",
  bold: "/fonts/invoice/outfit-semibold.ttf",
} as const;

interface PdfAssets {
  fonts: { normal: string; bold: string };
  logo: Uint8Array;
}

let assetsPromise: Promise<PdfAssets> | null = null;

async function fetchBytes(src: string): Promise<Uint8Array> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Could not load ${src} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Fetched once per session; a failed load is retried on the next click. */
function loadAssets(issuer: InvoiceIssuer): Promise<PdfAssets> {
  assetsPromise ??= Promise.all([
    fetchBytes(FONT_FILES.normal),
    fetchBytes(FONT_FILES.bold),
    fetchBytes(issuer.logo.src),
  ])
    .then(([normal, bold, logo]) => ({
      fonts: { normal: toBase64(normal), bold: toBase64(bold) },
      logo,
    }))
    .catch((error: unknown) => {
      assetsPromise = null;
      throw error;
    });
  return assetsPromise;
}

// ── Layout ─────────────────────────────────────────────────────

type Rgb = readonly [number, number, number];
const INK: Rgb = [17, 17, 17];
const BODY: Rgb = [55, 65, 81];
const MUTED: Rgb = [107, 114, 128];
const RULE: Rgb = [229, 231, 235];

const PILL: Record<string, { fill: Rgb; text: Rgb }> = {
  Paid: { fill: [220, 245, 228], text: [21, 128, 61] },
  Cancelled: { fill: [254, 226, 226], text: [185, 28, 28] },
  "Awaiting payment": { fill: [254, 243, 199], text: [180, 83, 9] },
  Unpaid: { fill: [254, 243, 199], text: [180, 83, 9] },
};
const PILL_DEFAULT = { fill: [243, 244, 246] as Rgb, text: MUTED };

const PAGE_MARGIN = 48;
const PAD_Y = 9;
const PAD_X = 6;
const COL = { index: 24, qty: 40, unit: 96, amount: 104 };

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

interface NoteLine {
  value: string[];
  size: number;
  bold?: boolean;
  color: Rgb;
  /** Baseline to baseline. */
  lead: number;
  /** Space above the first line. */
  gap: number;
}

/** The text left of the totals, wrapped to `width`, so its height is known first. */
function noteLines(
  doc: jsPDF,
  data: InvoicePdfData,
  issuer: InvoiceIssuer,
  width: number,
): NoteLine[] {
  const line = (
    value: string,
    size: number,
    color: Rgb,
    opts: { bold?: boolean; lead?: number; gap?: number } = {},
  ): NoteLine => {
    doc.setFont(FONT, opts.bold ? "bold" : "normal");
    doc.setFontSize(size);
    return {
      value: doc.splitTextToSize(value, width) as string[],
      size,
      bold: opts.bold,
      color,
      lead: opts.lead ?? Math.round(size * 1.3),
      gap: opts.gap ?? 0,
    };
  };

  if (data.kind !== "proforma") {
    return [
      line(`Thank you for shopping with ${issuer.name}.`, 10, INK, { bold: true, lead: 14 }),
      line(
        `For questions about this invoice, write to ${issuer.email} and quote ${data.invoiceNumber}.`,
        8.5,
        MUTED,
        { lead: 10 },
      ),
    ];
  }

  const accounts = data.bankAccounts ?? [];
  const lines: NoteLine[] = [line("Pay by bank transfer", 10, INK, { bold: true, lead: 16 })];
  accounts.forEach((account, i) => {
    const gap = i === 0 ? 0 : 7;
    lines.push(line(account.bankName, 9.5, INK, { bold: true, lead: 12.5, gap }));
    lines.push(line(account.accountNumber, 9.5, INK, { lead: 12.5 }));
    lines.push(line(account.accountName, 9, BODY, { lead: 12.5 }));
  });
  if (!accounts.length) {
    lines.push(line(`Write to ${issuer.email} for our bank details.`, 9, BODY, { lead: 12.5 }));
  }
  const until = data.validUntil ? ` These prices hold until ${formatDate(data.validUntil)}.` : "";
  lines.push(
    line(`Use ${data.invoiceNumber} as the transfer narration.${until}`, 8.5, MUTED, {
      lead: 11,
      gap: 8,
    }),
    line(
      `This is not a receipt. We issue the final invoice when your payment arrives. For questions, write to ${issuer.email}.`,
      8.5,
      MUTED,
      { lead: 11, gap: 3 },
    ),
  );
  return lines;
}

export async function buildInvoicePdf(
  data: InvoicePdfData,
  issuer: InvoiceIssuer = INVOICE_ISSUER,
): Promise<Blob> {
  const [{ jsPDF }, { autoTable }, assets] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadAssets(issuer),
  ]);

  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.addFileToVFS("outfit-regular.ttf", assets.fonts.normal);
  doc.addFileToVFS("outfit-semibold.ttf", assets.fonts.bold);
  doc.addFont("outfit-regular.ttf", FONT, "normal");
  doc.addFont("outfit-semibold.ttf", FONT, "bold");
  const isProforma = data.kind === "proforma";
  const title = isProforma ? "Pro forma invoice" : "Invoice";
  doc.setProperties({
    title: `${title} ${data.invoiceNumber}`,
    author: issuer.name,
    creator: issuer.name,
  });

  const money = (amount: number) =>
    formatMoney({ amount, currency: data.currency });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = PAGE_MARGIN;
  const right = W - M;
  const text = (
    value: string | string[],
    x: number,
    y: number,
    opts: { size: number; bold?: boolean; color: Rgb; align?: "left" | "right" | "center" },
  ) => {
    doc.setFont(FONT, opts.bold ? "bold" : "normal");
    doc.setFontSize(opts.size);
    doc.setTextColor(...opts.color);
    doc.text(value, x, y, { align: opts.align ?? "left" });
  };

  // Accent bar and logo
  doc.setFillColor(...issuer.accent);
  doc.rect(0, 0, W, 5, "F");
  const logoW = 150;
  const logoH = (logoW * issuer.logo.height) / issuer.logo.width;
  doc.addImage(assets.logo, "PNG", M, 40, logoW, logoH);

  // Title, number and status
  text(title, right, 62, { size: 26, bold: true, color: INK, align: "right" });
  text(data.invoiceNumber, right, 80, { size: 10, color: MUTED, align: "right" });
  const pill = PILL[data.statusLabel] ?? PILL_DEFAULT;
  doc.setFont(FONT, "bold");
  doc.setFontSize(8.5);
  const pillW = doc.getTextWidth(data.statusLabel) + 18;
  doc.setFillColor(...pill.fill);
  doc.roundedRect(right - pillW, 89, pillW, 17, 8.5, 8.5, "F");
  text(data.statusLabel, right - pillW / 2, 100.5, {
    size: 8.5,
    bold: true,
    color: pill.text,
    align: "center",
  });

  // From / Bill to / Details
  const top = 140;
  const colW = (W - 2 * M) / 3;
  const block = (heading: string, lines: string[], x: number): number => {
    text(heading, x, top, { size: 8.5, bold: true, color: MUTED });
    let y = top + 16;
    lines.forEach((line, i) => {
      doc.setFont(FONT, i === 0 ? "bold" : "normal");
      doc.setFontSize(9.5);
      const wrapped = doc.splitTextToSize(line, colW - 16) as string[];
      text(wrapped, x, y, { size: 9.5, bold: i === 0, color: i === 0 ? INK : BODY });
      y += 13 * wrapped.length;
    });
    return y;
  };

  const fromEnd = block(
    "From",
    [issuer.name, ...issuer.addressLines, issuer.phone, issuer.email].filter(
      (l): l is string => Boolean(l),
    ),
    M,
  );
  const c = data.customer;
  const billEnd = block(
    "Bill to",
    // A company bills first (bold); the contact person follows.
    [c.company, c.name, ...c.addressLines, c.phone, c.email].filter(
      (l): l is string => Boolean(l),
    ),
    M + colW,
  );

  const detailX = M + 2 * colW;
  const details: [string, string | undefined][] = [
    [isProforma ? "Date" : "Invoice date", formatDate(data.issuedAt)],
    ["Valid until", data.validUntil && formatDate(data.validUntil)],
    ["Order", data.orderRef],
    ["Payment", data.payment?.method],
    ["Reference", data.payment?.reference],
  ];
  text("Details", detailX, top, { size: 8.5, bold: true, color: MUTED });
  let detailEnd = top + 16;
  for (const [label, value] of details) {
    if (!value) continue;
    doc.setFont(FONT, "normal");
    doc.setFontSize(9.5);
    const labelW = doc.getTextWidth(label) + 12;
    const wrapped = doc.splitTextToSize(value, right - detailX - labelW) as string[];
    text(label, detailX, detailEnd, { size: 9.5, color: MUTED });
    text(wrapped, right, detailEnd, { size: 9.5, color: INK, align: "right" });
    detailEnd += 15 + 12 * (wrapped.length - 1);
  }

  // Items
  const itemW = W - 2 * M - COL.index - COL.qty - COL.unit - COL.amount;
  const itemLines = data.items.map((item) => {
    doc.setFont(FONT, "bold");
    doc.setFontSize(9.5);
    const name = doc.splitTextToSize(item.name, itemW - 2 * PAD_X) as string[];
    doc.setFont(FONT, "normal");
    doc.setFontSize(8);
    const metaText = [item.variant, item.sku && `SKU ${item.sku}`]
      .filter(Boolean)
      .join("  ·  ");
    const meta = metaText
      ? (doc.splitTextToSize(metaText, itemW - 2 * PAD_X) as string[])
      : [];
    return { name, meta };
  });

  autoTable(doc, {
    startY: Math.max(fromEnd, billEnd, detailEnd) + 24,
    margin: { left: M, right: M, bottom: 72 },
    theme: "plain",
    head: [["#", "Item", "Qty", "Unit price", "Amount"]],
    body: data.items.map((item, i) => [
      String(i + 1),
      "",
      String(item.quantity),
      money(item.unitPrice),
      money(item.total),
    ]),
    styles: {
      font: FONT,
      fontSize: 9.5,
      textColor: [...INK],
      cellPadding: { top: PAD_Y, bottom: PAD_Y, left: PAD_X, right: PAD_X },
      valign: "top",
    },
    headStyles: {
      fontStyle: "bold",
      fontSize: 8.5,
      textColor: [...MUTED],
      lineColor: [...INK],
      lineWidth: { bottom: 0.8 },
    },
    bodyStyles: { lineColor: [...RULE], lineWidth: { bottom: 0.6 } },
    columnStyles: {
      0: { cellWidth: COL.index, textColor: [...MUTED] },
      1: { cellWidth: itemW },
      2: { cellWidth: COL.qty, halign: "right" },
      3: { cellWidth: COL.unit, halign: "right" },
      4: { cellWidth: COL.amount, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (d: CellHookData) => {
      if (d.section === "head" && d.column.index >= 2) d.cell.styles.halign = "right";
      // Flush the table to the margins so it lines up with the totals.
      const pad =
        d.section === "head"
          ? { top: 0, bottom: 8, left: PAD_X, right: PAD_X }
          : { top: PAD_Y, bottom: PAD_Y, left: PAD_X, right: PAD_X };
      if (d.column.index === 0) pad.left = 0;
      if (d.column.index === 4) pad.right = 0;
      d.cell.styles.cellPadding = pad;
      if (d.section === "body" && d.column.index === 1) {
        const lines = itemLines[d.row.index];
        d.cell.styles.minCellHeight =
          2 * PAD_Y + 12 * lines.name.length + 10 * lines.meta.length + 2;
      }
    },
    didDrawCell: (d: CellHookData) => {
      if (d.section !== "body" || d.column.index !== 1) return;
      const lines = itemLines[d.row.index];
      const x = d.cell.x + PAD_X;
      const y = d.cell.y + PAD_Y + 7;
      text(lines.name, x, y, { size: 9.5, bold: true, color: INK });
      if (lines.meta.length) {
        text(lines.meta, x, y + 12 * lines.name.length, { size: 8, color: MUTED });
      }
    },
  });

  // Totals
  const tableEnd = (doc as jsPDF & { lastAutoTable: { finalY: number } })
    .lastAutoTable.finalY;
  const labelX = right - 230;
  const notes = noteLines(doc, data, issuer, labelX - M - 24);
  const notesHeight = notes.reduce((h, l) => h + l.gap + l.lead * l.value.length, 0);
  const needed = Math.max(130, notesHeight + 10);
  let y = tableEnd + 22;
  if (y + needed > H - 72) {
    doc.addPage();
    y = M + 10;
  }
  const blockTop = y;
  const row = (label: string, value: string) => {
    text(label, labelX, y, { size: 9.5, color: MUTED });
    text(value, right, y, { size: 9.5, color: INK, align: "right" });
    y += 17;
  };
  row("Subtotal", money(data.subtotal));
  if (data.discount) row("Discount", `−${money(data.discount)}`);
  if (data.shipping) row("Delivery", money(data.shipping));
  if (data.tax) row(data.taxRate ? `Tax (${data.taxRate}%)` : "Tax", money(data.tax));
  doc.setDrawColor(...issuer.accent);
  doc.setLineWidth(1.2);
  doc.line(labelX, y - 7, right, y - 7);
  y += 12;
  text("Total", labelX, y, { size: 13, bold: true, color: INK });
  text(money(data.total), right, y, { size: 13, bold: true, color: INK, align: "right" });

  // Notes left of the totals: thanks, or transfer details on a pro forma
  let noteY = blockTop;
  for (const line of notes) {
    noteY += line.gap;
    for (const part of line.value) {
      text(part, M, noteY, { size: line.size, bold: line.bold, color: line.color });
      noteY += line.lead;
    }
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.6);
    doc.line(M, H - 52, right, H - 52);
    text(
      [issuer.name, issuer.addressLines.join(", "), issuer.website].join("  ·  "),
      M,
      H - 36,
      { size: 8, color: MUTED },
    );
    text(`Page ${p} of ${pages}`, right, H - 36, { size: 8, color: MUTED, align: "right" });
  }

  return doc.output("blob");
}

export async function downloadInvoicePdf(data: InvoicePdfData): Promise<void> {
  const blob = await buildInvoicePdf(data);
  downloadBlob(blob, `${data.invoiceNumber}.pdf`);
}
