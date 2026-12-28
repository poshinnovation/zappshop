/**
 * What goes on a bill, in one place: shared by the on-screen receipt,
 * WhatsApp / SMS text, the browser print and the Bluetooth printer.
 * GST-registered shops get a TAX INVOICE (GSTIN, HSN, CGST/SGST or IGST);
 * others get a plain bill.
 */
import { dueOf, gstRegistered, qtyLabel, settingsOf } from "./gst";
import type { Invoice, Line, Store } from "./types";
import { cleanLines, inr } from "./utils";

export type Row = { label: string; value: string; bold?: boolean; muted?: boolean };

export const MODE_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", due: "Credit (due)", online: "Online", mixed: "Split", wallet: "Wallet", gift: "Gift card" };
export const TYPE_LABEL: Record<string, string> = { dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery" };

const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

export function billTitle(store: Store, inv: Invoice, draft: boolean, title?: string) {
  if (draft) return title ?? "Bill";
  if (inv.status === "void") return `VOID · Bill #${inv.number}`;
  if (inv.pending) return "Bill (offline, number on upload)";
  return `${gstRegistered(store) ? "Tax invoice" : "Bill"} #${inv.number}`;
}

/** Shop details printed under the name. */
export function shopLines(store: Store): string[] {
  const s = settingsOf(store);
  return [
    s.legalName && s.legalName !== store.name ? s.legalName : "",
    store.address,
    store.phone ? `Ph: ${store.phone}` : "",
    s.gstin ? `GSTIN: ${s.gstin.toUpperCase()}` : "",
    s.fssai ? `FSSAI: ${s.fssai}` : "",
  ].filter(Boolean);
}

/** Order / customer details under the bill number. */
export function infoLines(inv: Invoice): string[] {
  return [
    [inv.order_type && inv.order_type !== "dine_in" ? TYPE_LABEL[inv.order_type] : "", inv.table_label ? `Table ${inv.table_label}` : "", inv.source ? inv.source : ""].filter(Boolean).join(" · "),
    inv.customer_name ? `Customer: ${inv.customer_name}` : "",
    inv.customer_phone ? `Mobile: ${inv.customer_phone}` : "",
    inv.customer_gstin ? `Customer GSTIN: ${inv.customer_gstin}` : "",
    inv.staff_name ? `Billed by: ${inv.staff_name}` : "",
  ].filter(Boolean);
}

/** Second line of a dish: size / add-ons, HSN and GST % (GST shops). */
export function lineDetail(store: Store, l: Line): string {
  const parts: string[] = [];
  if (l.addons?.length) parts.push(l.addons.map((a) => a.name).join(", "));
  if (l.note) parts.push(`“${l.note}”`);
  if (gstRegistered(store)) {
    if (l.hsn) parts.push(`HSN ${l.hsn}`);
    parts.push(`GST ${pct(l.tax_rate ?? store.tax_rate)}`);
  }
  return parts.join(" · ");
}

export const qtyPrice = (l: Line) => `${qtyLabel(l)} × ${inr(l.price)}`;

/** Totals block: subtotal, discount, charges, GST split, round-off, total. */
export function totalRows(store: Store, inv: Invoice, draft = false): Row[] {
  const rows: Row[] = [{ label: "Subtotal", value: inr(inv.subtotal) }];
  if (inv.discount) rows.push({ label: inv.discount_reason ? `Discount (${inv.discount_reason})` : inv.coupon_code ? `Discount (${inv.coupon_code})` : "Discount", value: `-${inr(inv.discount)}` });
  if (inv.service_charge) rows.push({ label: `Service charge`, value: inr(inv.service_charge) });
  if (inv.packaging) rows.push({ label: "Packaging", value: inr(inv.packaging) });
  if (inv.delivery_charge) rows.push({ label: "Delivery", value: inr(inv.delivery_charge) });
  const slabs = (inv.tax_breakup ?? []).filter((t) => t.tax > 0);
  if (inv.tax > 0) {
    if (gstRegistered(store)) {
      const taxable = (inv.tax_breakup ?? []).reduce((s, t) => s + t.taxable, 0);
      if (taxable) rows.push({ label: inv.tax_inclusive ? "Taxable value (incl. in prices)" : "Taxable value", value: inr(taxable), muted: true });
    }
    if (!slabs.length) rows.push({ label: `GST (${pct(store.tax_rate)})`, value: inr(inv.tax) });
    for (const t of slabs) {
      if (inv.igst && inv.igst > 0) rows.push({ label: `IGST ${pct(t.rate)}`, value: inr(t.tax) });
      else {
        const c = Math.round((t.tax / 2) * 100) / 100;
        rows.push({ label: `CGST ${pct(t.rate / 2)}`, value: inr(c) }, { label: `SGST ${pct(t.rate / 2)}`, value: inr(Math.round((t.tax - c) * 100) / 100) });
      }
    }
    if (inv.tax_inclusive) rows.push({ label: "(GST included in prices)", value: "", muted: true });
  }
  if (inv.round_off) rows.push({ label: "Round off", value: `${inv.round_off > 0 ? "+" : "-"}${inr(Math.abs(inv.round_off))}` });
  rows.push({ label: draft ? "AMOUNT DUE" : "TOTAL", value: inr(inv.total), bold: true });
  return rows;
}

/** "Paid · Cash" / "Cash ₹200 + UPI ₹150" / "Due ₹300". */
export function paymentText(inv: Invoice): string {
  if (inv.status === "void") return `VOID${inv.void_reason ? ` · ${inv.void_reason}` : ""}`;
  const pays = (inv.payments ?? []).filter((p) => p.amount > 0);
  const due = dueOf(inv);
  if (pays.length > 1) return pays.map((p) => `${MODE_LABEL[p.mode] ?? p.mode} ${inr(p.amount)}`).join(" + ");
  if (due > 0) return `On credit · ${inr(due)} due`;
  return `Paid · ${MODE_LABEL[pays[0]?.mode ?? inv.payment_mode] ?? inv.payment_mode}`;
}

export function loyaltyText(inv: Invoice): string {
  const bits = [];
  if (inv.points_redeemed) bits.push(`${inv.points_redeemed} points used`);
  if (inv.points_earned) bits.push(`${inv.points_earned} points earned`);
  return bits.join(" · ");
}

export function footerText(store: Store) {
  return settingsOf(store).billFooter?.trim() || "Thank you! Visit again";
}

export const showBranding = (store: Store) => !settingsOf(store).hideBranding;

/** All lines of the bill as plain text (WhatsApp uses *bold*). */
export function billText(store: Store, inv: Invoice, draft: boolean, title?: string, whatsapp = true) {
  const b = (s: string) => (whatsapp ? `*${s}*` : s);
  const lines = cleanLines(inv.lines);
  const when = new Date(inv.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const rows = lines.map((l) => {
    const d = lineDetail(store, l);
    return `${qtyLabel(l)} × ${l.name} — ${inr(l.price * l.qty)}${d ? `\n   ${d}` : ""}`;
  });
  const tot = totalRows(store, inv, draft).filter((r) => r.value);
  return [
    b(store.name),
    ...shopLines(store),
    `${billTitle(store, inv, draft, title)} · ${when}`,
    ...infoLines(inv),
    "",
    ...rows,
    "────────────",
    ...tot.map((r) => (r.bold ? b(`${r.label}: ${r.value}`) : `${r.label}: ${r.value}`)),
    draft ? (store.upi_id ? `Pay by UPI: ${store.upi_id}` : null) : paymentText(inv),
    loyaltyText(inv) || null,
    "",
    footerText(store),
  ]
    .filter((x) => x !== null)
    .join("\n");
}
