import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { Invoice, InvoiceLine } from "@prisma/client";
import {
  invoiceRef,
  invoiceTotals,
  issueDateLabel,
  lineAmountCents,
  moneyCents,
} from "@/lib/invoice-totals";
import type { InvoiceSeller } from "@/lib/invoices";

// Draws the invoice a client receives. costCents and the margin are Admin-only
// and are deliberately never read here beyond the shared totals helper.

const INK = rgb(0.137, 0.306, 0.282);
const MUTED = rgb(0.306, 0.455, 0.443);
const RULE = rgb(0.87, 0.86, 0.82);
const LINK = rgb(0.1, 0.35, 0.65);
const CORAL = rgb(0.72, 0.29, 0.14);

const PAGE: [number, number] = [612, 792]; // US Letter
const LEFT = 48;
const RIGHT = PAGE[0] - 48;
const BOTTOM = 60;

function wrap(value: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const paragraph of value.replace(/\r/g, "").replace(/\t/g, " ").split("\n")) {
    let line = "";
    for (let word of paragraph.split(" ")) {
      const joined = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(joined, size) <= width) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      // A single word wider than the column (a long link) is cut to fit.
      while (font.widthOfTextAtSize(word, size) > width) {
        let n = word.length - 1;
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

export async function renderInvoicePdf(
  invoice: Invoice & { lines: InvoiceLine[] },
  seller: InvoiceSeller,
  cardLink: string | null,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ref = invoiceRef(invoice.invoiceNumber);
  doc.setTitle(`Invoice ${ref} - ${seller.businessName}`);
  doc.setAuthor(seller.businessName);

  let page = doc.addPage(PAGE);
  let y = PAGE[1] - 48;

  const text = (
    value: string,
    x: number,
    atY: number,
    o: { size?: number; font?: PDFFont; color?: typeof INK; right?: boolean } = {},
  ) => {
    const size = o.size ?? 10;
    const font = o.font ?? regular;
    page.drawText(value, {
      x: o.right ? x - font.widthOfTextAtSize(value, size) : x,
      y: atY,
      size,
      font,
      color: o.color ?? INK,
    });
  };
  const rule = (atY: number, from = LEFT, thickness = 0.7, color = RULE) =>
    page.drawLine({
      start: { x: from, y: atY },
      end: { x: RIGHT, y: atY },
      thickness,
      color,
    });
  // Draws wrapped text down from `atY` and returns the next free position.
  const block = (
    value: string,
    x: number,
    atY: number,
    width: number,
    o: { size?: number; font?: PDFFont; color?: typeof INK } = {},
  ) => {
    for (const line of wrap(value, o.font ?? regular, o.size ?? 10, width)) {
      text(line, x, atY, o);
      atY -= 14;
    }
    return atY;
  };
  const room = (height: number) => {
    if (y - height >= BOTTOM) return false;
    page = doc.addPage(PAGE);
    y = PAGE[1] - 60;
    return true;
  };

  // --- Header ---
  try {
    const png = await doc.embedPng(
      await readFile(path.join(process.cwd(), "public/brand/riaya-logo.png")),
    );
    const size = png.scaleToFit(130, 95);
    page.drawImage(png, { x: LEFT, y: y - size.height, ...size });
  } catch {
    // The logo is decoration; the business name is printed below regardless.
  }
  text("Invoice", RIGHT, y - 20, { size: 24, font: bold, right: true });
  if (invoice.status === "DRAFT" || invoice.status === "VOID") {
    text(invoice.status === "DRAFT" ? "DRAFT, not yet issued" : "VOID, do not pay", RIGHT, y - 38, {
      font: bold,
      color: CORAL,
      right: true,
    });
  }
  let metaY = y - 56;
  for (const [label, value] of [
    ["Invoice no.", ref],
    ["Invoice date", issueDateLabel(invoice.issueDate)],
    ["Payment due", invoice.paymentTerms],
  ]) {
    text(label, 350, metaY, { color: MUTED });
    const lines = wrap(value, regular, 10, RIGHT - 430);
    for (const line of lines) {
      text(line, RIGHT, metaY, { right: true });
      metaY -= 15;
    }
  }
  y = Math.min(y - 120, metaY - 12);

  // --- From / Bill to ---
  const colWidth = (RIGHT - LEFT) / 2 - 12;
  const party = (x: number, heading: string, name: string, rest: (string | null)[]) => {
    text(heading, x, y, { size: 9, font: bold, color: MUTED });
    let at = block(name, x, y - 15, colWidth, { font: bold });
    for (const r of rest) if (r) at = block(r, x, at, colWidth);
    return at;
  };
  const fromEnd = party(LEFT, "From", seller.businessName, [seller.address, seller.email]);
  const toEnd = party(LEFT + colWidth + 24, "Bill to", invoice.clientName, [
    invoice.project && `Project: ${invoice.project}`,
    invoice.clientContact && `Attention: ${invoice.clientContact}`,
    invoice.clientAddress,
    invoice.clientEmail,
  ]);
  y = Math.min(fromEnd, toEnd) - 12;

  if (invoice.summary) {
    text("For", LEFT, y, { size: 9, font: bold, color: MUTED });
    y = block(invoice.summary, LEFT, y - 15, RIGHT - LEFT) - 10;
  }

  // --- Lines ---
  const COL = { qty: 352, hours: 405, rate: 475, amount: RIGHT };
  const tableHead = () => {
    const o = { size: 9, font: bold, color: MUTED };
    text("Description", LEFT, y, o);
    text("Sitters / qty", COL.qty, y, { ...o, right: true });
    text("Hours each", COL.hours + 8, y, { ...o, right: true });
    text("Rate", COL.rate, y, { ...o, right: true });
    text("Amount", COL.amount, y, { ...o, right: true });
    rule(y - 7, LEFT, 1.4, INK);
    y -= 24;
  };
  room(80);
  tableHead();
  for (const line of invoice.lines) {
    const width = 235;
    const height =
      14 *
      (wrap(line.description, bold, 10, width).length +
        (line.details ? wrap(line.details, regular, 10, width).length : 0));
    if (room(height + 10)) tableHead();
    text(String(line.quantity), COL.qty, y, { right: true });
    text(line.hours === null ? "Flat" : String(Number(line.hours)), COL.hours + 8, y, { right: true });
    text(moneyCents(line.rateCents), COL.rate, y, { right: true });
    text(moneyCents(lineAmountCents(line)), COL.amount, y, { right: true });
    let at = block(line.description, LEFT, y, width, { font: bold });
    if (line.details) at = block(line.details, LEFT, at, width);
    rule(at + 5);
    y = at - 11;
  }

  // --- Totals ---
  const totals = invoiceTotals(invoice.lines, invoice.hstBasisPoints);
  room(80);
  y -= 6;
  const totalsLeft = 350;
  text("Subtotal", totalsLeft, y);
  text(moneyCents(totals.subtotal), RIGHT, y, { right: true });
  if (invoice.hstBasisPoints > 0) {
    y -= 17;
    text(`HST (${invoice.hstBasisPoints / 100}%)`, totalsLeft, y);
    text(moneyCents(totals.hst), RIGHT, y, { right: true });
  }
  rule(y - 9, totalsLeft, 1.4, INK);
  y -= 28;
  text("Total (CAD)", totalsLeft, y, { size: 14, font: bold });
  text(moneyCents(totals.total), RIGHT, y, { size: 14, font: bold, right: true });
  y -= 36;

  // --- Footer sections ---
  if (cardLink) {
    room(29);
    text("Pay by card", LEFT, y, { size: 9, font: bold, color: MUTED });
    y -= 15;
    text(cardLink, LEFT, y, { color: LINK });
    // Many PDF viewers only make a printed address clickable if told to.
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [LEFT, y - 3, LEFT + regular.widthOfTextAtSize(cardLink, 10), y + 10],
          Border: [0, 0, 0],
          A: { Type: "Action", S: "URI", URI: PDFString.of(cardLink) },
        }),
      ),
    );
    y -= 24;
  }
  for (const [heading, value] of [
    ["How to pay", seller.paymentInstructions],
    // Only relevant, and only required, when HST is actually charged.
    ["HST registration no.", invoice.hstBasisPoints > 0 ? seller.hstNumber : null],
    ["Notes", invoice.notes],
  ] as const) {
    if (!value) continue;
    const lines = wrap(value, regular, 10, RIGHT - LEFT);
    room(15 + Math.min(lines.length, 3) * 14);
    text(heading, LEFT, y, { size: 9, font: bold, color: MUTED });
    y -= 15;
    for (const line of lines) {
      room(14);
      text(line, LEFT, y);
      y -= 14;
    }
    y -= 10;
  }

  const pages = doc.getPages();
  if (pages.length > 1) {
    pages.forEach((p, i) =>
      p.drawText(`${ref}, page ${i + 1} of ${pages.length}`, {
        x: LEFT,
        y: 32,
        size: 8,
        font: regular,
        color: MUTED,
      }),
    );
  }
  return doc.save();
}
