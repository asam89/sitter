// Invoice maths and labels, kept free of server imports so the form can show
// the same totals the PDF will.
//
// Money is held in whole cents and hours in hundredths, so totals never pick
// up floating-point error.

export const MAX_INVOICE_LINES = 30;

export function invoiceRef(invoiceNumber: number): string {
  return `INV-${String(invoiceNumber).padStart(6, "0")}`;
}

const centsFmt = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function moneyCents(cents: number): string {
  return `${cents < 0 ? "-" : ""}$${centsFmt.format(Math.abs(cents) / 100)}`;
}

// issueDate is a calendar date, which Prisma reads as UTC midnight. Format it
// in UTC, or Toronto time would show the day before.
const issueDateFmt = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function issueDateLabel(date: Date): string {
  return issueDateFmt.format(date);
}

export function todayInToronto(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export type InvoiceLineAmounts = {
  quantity: number;
  hours: { toString(): string } | null; // Prisma Decimal, or null when flat
  rateCents: number;
  costCents: number | null;
};

function multiply(
  quantity: number,
  hours: InvoiceLineAmounts["hours"],
  cents: number,
): number {
  if (hours === null) return quantity * cents;
  const hundredths = Math.round(Number(hours.toString()) * 100);
  return Math.round((quantity * hundredths * cents) / 100);
}

export function lineAmountCents(line: InvoiceLineAmounts): number {
  return multiply(line.quantity, line.hours, line.rateCents);
}

export function invoiceTotals(
  lines: InvoiceLineAmounts[],
  hstBasisPoints: number,
) {
  const subtotal = lines.reduce((sum, l) => sum + lineAmountCents(l), 0);
  const hst = Math.round((subtotal * hstBasisPoints) / 10_000);
  const cost = lines.reduce(
    (sum, l) => sum + multiply(l.quantity, l.hours, l.costCents ?? 0),
    0,
  );
  return {
    subtotal,
    hst,
    total: subtotal + hst,
    cost,
    // HST is collected for the government, so it is never part of the margin.
    margin: subtotal - cost,
    // A line with no cost entered would otherwise look like pure profit.
    costMissing: lines.some((l) => l.costCents === null),
  };
}
