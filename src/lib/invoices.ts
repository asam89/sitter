import { z } from "zod";
import type { InvoiceSettings } from "@prisma/client";
import { MAX_INVOICE_LINES } from "@/lib/invoice-totals";
import { prisma } from "@/lib/prisma";

// Invoices to organizations for event babysitting (see docs/invoices.md).
//
// What Ri'aya pays (costCents) is for Admins only and must never reach the PDF
// or the client's email. The maths lives in invoice-totals.ts.

// --- Seller details -------------------------------------------------------

const sellerSchema = z.object({
  businessName: z.string(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  paymentInstructions: z.string().nullable(),
  hstNumber: z.string().nullable(),
});

export type InvoiceSeller = z.infer<typeof sellerSchema>;

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  return prisma.invoiceSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });
}

export function sellerFromSettings(s: InvoiceSettings): InvoiceSeller {
  return {
    businessName: s.businessName,
    address: s.address,
    email: s.email,
    paymentInstructions: s.paymentInstructions,
    hstNumber: s.hstNumber,
  };
}

// The details saved with a sent invoice, or today's settings for a draft.
export function sellerFor(
  invoice: { seller: unknown },
  settings: InvoiceSettings,
): InvoiceSeller {
  const saved = sellerSchema.safeParse(invoice.seller);
  return saved.success ? saved.data : sellerFromSettings(settings);
}

// Why an invoice can't go out yet, or null when it can.
export function sendBlocker(
  seller: InvoiceSeller,
  hstBasisPoints: number,
  cardOffered: boolean,
): string | null {
  if (!seller.address) return "Add your business address in Invoice details first.";
  if (!seller.paymentInstructions && !cardOffered) {
    return "Add how clients should pay you in Invoice details first.";
  }
  if (hstBasisPoints > 0 && !seller.hstNumber) {
    return "This invoice charges HST. Add your HST registration number in Invoice details first, or set HST to 0.";
  }
  return null;
}

// --- Form input -----------------------------------------------------------

// The PDF uses a built-in font that only covers Western European letters.
// Refuse anything else on save: a clear message beats a garbled invoice.
const PRINTABLE = /^[\n\r\t\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u0152\u0153\u0160\u0161\u0178\u017d\u017e]*$/;
const UNPRINTABLE_MESSAGE =
  "Only English and French letters can be printed on the invoice. Remove any emoji or other alphabets.";

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (${max} characters at most).`)
    .regex(PRINTABLE, `${label}: ${UNPRINTABLE_MESSAGE}`);
const required = (label: string, max: number) =>
  text(label, max).min(1, `${label} is required.`);
const optional = (label: string, max: number) =>
  text(label, max).transform((v) => v || null);
const optionalEmail = (label: string) =>
  z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, {
      message: `${label} isn't a valid email address.`,
    })
    .transform((v) => v || null);

function toCents(value: string): number {
  const [dollars, cents = ""] = value.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

const MONEY = /^\d{1,6}(\.\d{1,2})?$/;
const cleanMoney = (v: string) => v.replace(/[$,\s]/g, "");

const lineSchema = z.object({
  description: required("Each line's description", 200),
  details: optional("Each line's details", 300),
  quantity: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,3}$/, "Sitters or quantity must be a whole number, 1 or more."),
  hours: z
    .string()
    .trim()
    .regex(/^(\d{1,3}(\.\d{1,2})?)?$/, "Hours must be a number such as 4 or 4.5, or blank for a flat item.")
    .refine((v) => v === "" || Number(v) > 0, "Hours must be more than 0, or blank for a flat item.")
    .transform((v) => v || null),
  rate: z
    .string()
    .transform(cleanMoney)
    .pipe(z.string().regex(MONEY, "Each line needs a rate, such as 25 or 25.50."))
    .transform(toCents),
  cost: z
    .string()
    .transform(cleanMoney)
    .pipe(
      z
        .string()
        .refine((v) => v === "" || MONEY.test(v), "What you pay must be an amount such as 20, or blank."),
    )
    .transform((v) => (v === "" ? null : toCents(v))),
});

function isRealDate(v: string): boolean {
  const date = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(v);
}

export const invoiceSchema = z.object({
  issueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an invoice date.")
    .refine(isRealDate, "Choose a real invoice date."),
  paymentTerms: required("Payment due", 100),
  clientName: required("Client name", 200),
  clientContact: optional("Contact name", 200),
  clientEmail: optionalEmail("Client email"),
  clientAddress: optional("Client address", 500),
  project: optional("Project", 200),
  summary: optional("What it's for", 500),
  notes: optional("Notes", 1000),
  hstPercent: z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "HST must be a percentage such as 13, or 0."),
  allowCard: z.boolean(),
  lines: z
    .array(lineSchema)
    .min(1, "Add at least one line.")
    .max(MAX_INVOICE_LINES, `An invoice can have ${MAX_INVOICE_LINES} lines at most.`),
});

export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const invoiceSettingsSchema = z.object({
  businessName: required("Business name", 200),
  address: optional("Business address", 500),
  email: optionalEmail("Email"),
  paymentInstructions: optional("How to pay", 1000),
  hstNumber: optional("HST number", 40),
});
