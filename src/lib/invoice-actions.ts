"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { getEmailProvider } from "@/lib/notifications";
import { renderInvoicePdf } from "@/lib/invoice-pdf";
import {
  invoiceRef,
  invoiceTotals,
  issueDateLabel,
  moneyCents,
  todayInToronto,
} from "@/lib/invoice-totals";
import {
  getInvoiceSettings,
  invoiceSchema,
  invoiceSettingsSchema,
  sellerFor,
  sellerFromSettings,
  sendBlocker,
} from "@/lib/invoices";
import {
  cardAvailable,
  closeInvoiceCheckout,
  payUrl,
  startInvoiceCheckout,
} from "@/lib/invoice-payments";
import type { ActionResult } from "@/lib/sitter-profile-actions";

export type InvoiceFormState = { error?: string; ok?: string };

const withLines = { lines: { orderBy: { position: "asc" as const } } };
const STALE: ActionResult = {
  ok: false,
  error: "This invoice changed since you opened it. Refresh the page and try again.",
};

function refresh(id: string) {
  revalidatePath("/admin/invoices");
  revalidatePath(`/admin/invoices/${id}`);
}

function field(fd: FormData, key: string): string {
  const v = fd.get(key);
  // Browsers submit textareas with \r\n.
  return typeof v === "string" ? v.replace(/\r\n/g, "\n") : "";
}

function parseInvoice(fd: FormData) {
  let lines: unknown;
  try {
    lines = JSON.parse(field(fd, "lines"));
  } catch {
    lines = [];
  }
  return invoiceSchema.safeParse({
    issueDate: field(fd, "issueDate"),
    paymentTerms: field(fd, "paymentTerms"),
    clientName: field(fd, "clientName"),
    clientContact: field(fd, "clientContact"),
    clientEmail: field(fd, "clientEmail"),
    clientAddress: field(fd, "clientAddress"),
    project: field(fd, "project"),
    summary: field(fd, "summary"),
    notes: field(fd, "notes"),
    hstPercent: field(fd, "hstPercent"),
    allowCard: fd.get("allowCard") === "on",
    lines,
  });
}

// Creates a draft, or saves changes to one. Once an invoice has gone out it is
// what the client was asked to pay, so it can only be voided and copied.
export async function saveInvoice(
  id: string | null,
  _prev: InvoiceFormState,
  fd: FormData,
): Promise<InvoiceFormState> {
  const admin = await requireRole("ADMIN");
  const parsed = parseInvoice(fd);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const { lines, hstPercent, issueDate, ...fields } = parsed.data;
  const data = {
    ...fields,
    issueDate: new Date(`${issueDate}T00:00:00Z`),
    hstBasisPoints: Math.round(Number(hstPercent || 0) * 100),
  };
  const lineRows = lines.map((l, position) => ({
    position,
    description: l.description,
    details: l.details,
    quantity: Number(l.quantity),
    hours: l.hours,
    rateCents: l.rate,
    costCents: l.cost,
  }));

  if (!id) {
    const created = await prisma.invoice.create({
      data: { ...data, createdById: admin.id, lines: { create: lineRows } },
    });
    refresh(created.id);
    redirect(`/admin/invoices/${created.id}`);
  }

  const saved = await prisma.$transaction(async (tx) => {
    // Checking the status in the update itself stops an edit landing on an
    // invoice another Admin has just sent.
    const { count } = await tx.invoice.updateMany({
      where: { id, status: "DRAFT" },
      data,
    });
    if (count === 0) return false;
    await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
    await tx.invoiceLine.createMany({
      data: lineRows.map((l) => ({ ...l, invoiceId: id })),
    });
    return true;
  });
  if (!saved) {
    return {
      error: "This invoice has already been sent, so it can't be edited. Void it and make a copy instead.",
    };
  }
  refresh(id);
  redirect(`/admin/invoices/${id}`);
}

export async function saveInvoiceSettings(
  _prev: InvoiceFormState,
  fd: FormData,
): Promise<InvoiceFormState> {
  await requireRole("ADMIN");
  const parsed = invoiceSettingsSchema.safeParse({
    businessName: field(fd, "businessName"),
    address: field(fd, "address"),
    email: field(fd, "email"),
    paymentInstructions: field(fd, "paymentInstructions"),
    hstNumber: field(fd, "hstNumber"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  await prisma.invoiceSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...parsed.data },
    update: parsed.data,
  });
  revalidatePath("/admin/invoices", "layout");
  return { ok: "Saved. Drafts and new invoices use these details; sent invoices keep the ones they went out with." };
}

// Moves a draft to SENT and freezes the seller details on it. The updatedAt
// check means the Admin sends exactly the version they were looking at.
async function issue(
  id: string,
  updatedAt: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: withLines });
  if (!invoice || invoice.status !== "DRAFT") return { ok: false, error: STALE.error! };
  const seller = sellerFromSettings(await getInvoiceSettings());
  const blocker = sendBlocker(seller, invoice.hstBasisPoints, cardAvailable(invoice));
  if (blocker) return { ok: false, error: blocker };
  const { count } = await prisma.invoice.updateMany({
    where: { id, status: "DRAFT", updatedAt: new Date(updatedAt) },
    data: {
      status: "SENT",
      sentAt: new Date(),
      seller,
      // Kept across a failed email, so a link that did arrive still works.
      payToken: invoice.payToken ?? randomBytes(24).toString("base64url"),
    },
  });
  return count === 1 ? { ok: true } : { ok: false, error: STALE.error! };
}

// For an invoice the Admin downloads and sends from their own email.
export async function markInvoiceSent(
  id: string,
  updatedAt: string,
): Promise<ActionResult> {
  await requireRole("ADMIN");
  const result = await issue(id, updatedAt);
  refresh(id);
  return result;
}

// Emails the PDF to the client. Works on a draft (which it issues) and again
// on a sent invoice, as a reminder or after a lost email.
export async function emailInvoice(
  id: string,
  updatedAt: string,
): Promise<ActionResult> {
  await requireRole("ADMIN");
  const before = await prisma.invoice.findUnique({
    where: { id },
    select: { status: true, clientEmail: true },
  });
  if (!before || (before.status !== "DRAFT" && before.status !== "SENT")) return STALE;
  if (!before.clientEmail) {
    return { ok: false, error: "Add the client's email address to the invoice first." };
  }

  const wasDraft = before.status === "DRAFT";
  if (wasDraft) {
    // Issued before emailing, so two clicks can't both send it.
    const issued = await issue(id, updatedAt);
    if (!issued.ok) return issued;
  }

  let to: string;
  try {
    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { id },
      include: withLines,
    });
    to = invoice.clientEmail!;
    const seller = sellerFor(invoice, await getInvoiceSettings());
    const ref = invoiceRef(invoice.invoiceNumber);
    const { total } = invoiceTotals(invoice.lines, invoice.hstBasisPoints);
    const link = payUrl(invoice);
    const pdf = await renderInvoicePdf(invoice, seller, link);
    const howToPay = [
      seller.paymentInstructions,
      link && `Pay by card: ${link}`,
    ].filter(Boolean);
    await getEmailProvider().sendMessage(to, {
      subject: `Invoice ${ref} from ${seller.businessName}`,
      body: [
        `Hello${invoice.clientContact ? ` ${invoice.clientContact}` : ""},`,
        `Please find attached invoice ${ref} for ${moneyCents(total)} CAD.` +
          (invoice.summary ? `\n\n${invoice.summary}` : ""),
        `Invoice date: ${issueDateLabel(invoice.issueDate)}\nPayment due: ${invoice.paymentTerms}`,
        `How to pay:\n${howToPay.join("\n\n") || "See the attached invoice."}`,
        seller.email
          ? `Questions? Write to ${seller.email}.`
          : "Questions? Reply to this email.",
        `Thank you,\n${seller.businessName}`,
      ].join("\n\n"),
      // The outbox can't store attachments, and the Admin is right here to try
      // again, so a failure is reported at once instead of being queued.
      retryLater: false,
      attachments: [
        { filename: `${ref}.pdf`, content: Buffer.from(pdf).toString("base64") },
      ],
    });
  } catch {
    if (wasDraft) {
      // It never reached the client, so it goes back to being a draft.
      await prisma.invoice.updateMany({
        where: { id, status: "SENT", emailedAt: null },
        data: { status: "DRAFT", sentAt: null, seller: Prisma.DbNull },
      });
    }
    refresh(id);
    return {
      ok: false,
      error: "The email didn't go through, so the invoice was not sent. Check the client's email address and try again.",
    };
  }
  // Outside the try: the client has it now, so nothing may undo the send.
  await prisma.invoice.update({
    where: { id },
    data: { emailedAt: new Date(), emailedTo: to },
  });
  refresh(id);
  return { ok: true };
}

export async function markInvoicePaid(id: string, note: string): Promise<ActionResult> {
  await requireRole("ADMIN");
  const { count } = await prisma.invoice.updateMany({
    where: { id, status: "SENT" },
    data: { status: "PAID", paidAt: new Date(), paidNote: note.trim().slice(0, 200) || null },
  });
  if (count === 0) {
    refresh(id);
    return STALE;
  }
  // Close the card page after the status change, so it can't be reopened.
  const paidByCard = await closeInvoiceCheckout(id);
  refresh(id);
  return paidByCard
    ? { ok: false, error: "The client has also paid this by card. If you received the money twice, refund the card payment in Stripe." }
    : { ok: true };
}

// Undo for a payment recorded by mistake.
export async function markInvoiceUnpaid(id: string): Promise<ActionResult> {
  await requireRole("ADMIN");
  const { count } = await prisma.invoice.updateMany({
    // A card payment really happened; undoing it means refunding in Stripe.
    where: { id, status: "PAID", stripePaymentIntentId: null },
    data: { status: "SENT", paidAt: null, paidNote: null },
  });
  refresh(id);
  return count === 1 ? { ok: true } : STALE;
}

export async function voidInvoice(id: string): Promise<ActionResult> {
  await requireRole("ADMIN");
  const { count } = await prisma.invoice.updateMany({
    where: { id, status: { in: ["DRAFT", "SENT"] } },
    data: { status: "VOID", voidedAt: new Date() },
  });
  if (count === 0) {
    refresh(id);
    return STALE;
  }
  const paidByCard = await closeInvoiceCheckout(id);
  refresh(id);
  return paidByCard
    ? { ok: false, error: "The client had already paid this by card, so it's marked paid instead. To cancel it, refund the payment in Stripe." }
    : { ok: true };
}

// A new draft with the same client and lines: for the next event, or to
// correct an invoice that already went out.
export async function copyInvoice(id: string): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const source = await prisma.invoice.findUnique({ where: { id }, include: withLines });
  if (!source) return STALE;
  const copy = await prisma.invoice.create({
    data: {
      issueDate: new Date(`${todayInToronto()}T00:00:00Z`),
      paymentTerms: source.paymentTerms,
      clientName: source.clientName,
      clientContact: source.clientContact,
      clientEmail: source.clientEmail,
      clientAddress: source.clientAddress,
      project: source.project,
      summary: source.summary,
      notes: source.notes,
      hstBasisPoints: source.hstBasisPoints,
      allowCard: source.allowCard,
      createdById: admin.id,
      lines: {
        create: source.lines.map((l) => ({
          position: l.position,
          description: l.description,
          details: l.details,
          quantity: l.quantity,
          hours: l.hours,
          rateCents: l.rateCents,
          costCents: l.costCents,
        })),
      },
    },
  });
  revalidatePath("/admin/invoices");
  redirect(`/admin/invoices/${copy.id}/edit`);
}

// The client pressing "Pay by card" on their /pay page. Public: the token in
// the link is the only key, and all it can do is open the payment.
export async function payInvoiceByCard(token: string): Promise<InvoiceFormState> {
  const url = await startInvoiceCheckout(String(token)).catch(() => null);
  if (!url) {
    return {
      error: "We couldn't open the card payment. Refresh the page and try again, or contact us to pay another way.",
    };
  }
  redirect(url);
}
