import type { InvoiceStatus } from "@prisma/client";

export const INVOICE_STATUS: Record<
  InvoiceStatus,
  { label: string; color: "slate" | "green" | "amber" | "red" }
> = {
  DRAFT: { label: "Draft", color: "slate" },
  SENT: { label: "Awaiting payment", color: "amber" },
  PAID: { label: "Paid", color: "green" },
  VOID: { label: "Void", color: "red" },
};
