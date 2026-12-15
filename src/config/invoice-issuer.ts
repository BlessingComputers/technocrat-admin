import { BRAND } from "./brand";

/**
 * The store as printed on a downloaded invoice PDF.
 *
 * Address and email match the storefront's `BUSINESS`
 * (storefront/src/shared/config/business.ts); change both together. No phone:
 * the sales lines rotate between named agents, so none is printed.
 */
export const INVOICE_ISSUER = {
  name: BRAND.name,
  addressLines: ["No 17, Kodesho Street", "Ikeja, Lagos, Nigeria"],
  email: "info@technocratng.com",
  website: "technocratng.com",
  /** RGB of the logo green (#499E59), for the top bar and the total rule. */
  accent: [73, 158, 89],
  /**
   * Served from public/. A 900px copy of brand/technocrat-stores.png; the
   * 4096px original makes a 13 MB PDF. Width and height are the file's size.
   */
  logo: { src: "/assets/invoice-logo.png", width: 900, height: 175 },
} as const satisfies InvoiceIssuer;

export interface InvoiceIssuer {
  name: string;
  addressLines: readonly string[];
  phone?: string;
  email: string;
  website: string;
  accent: readonly [number, number, number];
  logo: { src: string; width: number; height: number };
}
