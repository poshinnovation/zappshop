/**
 * Sales reports from bills: summary, items, categories, hours, days, GST
 * (rate-wise, HSN, GSTR-1 B2B / B2CS), payments, discounts, voids, staff,
 * channels and profit. Pure functions: the page loads bills and items once.
 */

import { dueOf, lineRate } from "./gst";
import type { Category, Invoice, Item, Store } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type Sum = { key: string; label: string; count: number; qty: number; amount: number; extra?: number };

function bump(map: Map<string, Sum>, key: string, label: string, amount: number, qty = 1, extra = 0) {
  const s = map.get(key) ?? { key, label, count: 0, qty: 0, amount: 0, extra: 0 };
  s.count += 1;
  s.qty += qty;
  s.amount += amount;
  s.extra = (s.extra ?? 0) + extra;
  map.set(key, s);
}
const out = (m: Map<string, Sum>) => [...m.values()].map((s) => ({ ...s, qty: r2(s.qty), amount: r2(s.amount), extra: r2(s.extra ?? 0) })).sort((a, b) => b.amount - a.amount);

/** Bills that count as sales (not void, not hidden). */
export const sales = (bills: Invoice[]) => bills.filter((b) => b.status !== "void" && !b.hidden);

/** Per line: its share of the bill after discount (excl. tax), used for item and HSN totals. */
function lineNet(b: Invoice) {
  const gross = b.lines.map((l) => l.price * l.qty);
  const sub = gross.reduce((a, g) => a + g, 0) || 1;
  const factor = (sub - Number(b.discount || 0)) / sub;
  return gross.map((g) => g * Math.max(0, factor));
}

export function summary(bills: Invoice[]) {
  const s = sales(bills);
  const total = r2(s.reduce((a, b) => a + Number(b.total), 0));
  const tax = r2(s.reduce((a, b) => a + Number(b.tax), 0));
  const discount = r2(s.reduce((a, b) => a + Number(b.discount), 0));
  const charges = r2(s.reduce((a, b) => a + Number(b.service_charge ?? 0) + Number(b.packaging ?? 0) + Number(b.delivery_charge ?? 0), 0));
  const due = r2(s.reduce((a, b) => a + dueOf(b), 0));
  const voids = bills.filter((b) => b.status === "void");
  const covers = s.length;
  return {
    bills: covers,
    total,
    net: r2(total - tax),
    tax,
    discount,
    charges,
    due,
    avg: covers ? r2(total / covers) : 0,
    voidCount: voids.length,
    voidAmount: r2(voids.reduce((a, b) => a + Number(b.total), 0)),
    roundOff: r2(s.reduce((a, b) => a + Number(b.round_off ?? 0), 0)),
  };
}

export function byItem(bills: Invoice[], items: Item[]) {
  const cost = new Map(items.map((i) => [i.id, Number(i.cost) || 0]));
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => {
    const net = lineNet(b);
    b.lines.forEach((l, i) => bump(m, l.name, l.name, net[i], l.qty, (cost.get(l.item_id ?? "") ?? 0) * l.qty));
  });
  return out(m); // extra = cost of goods
}

export function byCategory(bills: Invoice[], items: Item[], cats: Category[]) {
  const catOf = new Map(items.map((i) => [i.id, i.category_id]));
  const name = new Map(cats.map((c) => [c.id, c.name]));
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => {
    const net = lineNet(b);
    b.lines.forEach((l, i) => {
      const c = catOf.get(l.item_id ?? "") ?? "";
      bump(m, c || "none", name.get(c) ?? "Other / deleted items", net[i], l.qty);
    });
  });
  return out(m);
}

export function byHour(bills: Invoice[]) {
  const rows = Array.from({ length: 24 }, (_, h) => ({ key: String(h), label: `${h % 12 || 12}${h < 12 ? "am" : "pm"}`, count: 0, qty: 0, amount: 0 }));
  sales(bills).forEach((b) => {
    const r = rows[new Date(b.created_at).getHours()];
    r.count++;
    r.amount += Number(b.total);
  });
  return rows.map((r) => ({ ...r, amount: r2(r.amount) }));
}

export function byDay(bills: Invoice[], from: Date, to: Date) {
  const rows: Sum[] = [];
  const idx = new Map<string, Sum>();
  for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const k = d.toDateString();
    const row = { key: k, label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), count: 0, qty: 0, amount: 0 };
    rows.push(row);
    idx.set(k, row);
  }
  sales(bills).forEach((b) => {
    const r = idx.get(new Date(b.created_at).toDateString());
    if (r) { r.count++; r.amount = r2(r.amount + Number(b.total)); }
  });
  return rows;
}

export function byPayment(bills: Invoice[]) {
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => {
    const pays = b.payments?.length ? b.payments : [{ mode: b.payment_mode, amount: Number(b.total) }];
    pays.forEach((p) => bump(m, p.mode, p.mode, Number(p.amount)));
  });
  return out(m);
}

export function byStaff(bills: Invoice[]) {
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => bump(m, b.staff_name || "Owner", b.staff_name || "Owner", Number(b.total), 1, Number(b.discount)));
  return out(m); // extra = discounts given
}

export function byChannel(bills: Invoice[]) {
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => bump(m, b.source || "Own", b.source || "Own (QR / counter / website)", Number(b.total), 1, Number(b.commission ?? 0)));
  return out(m); // extra = commission
}

export function byType(bills: Invoice[]) {
  const m = new Map<string, Sum>();
  sales(bills).forEach((b) => bump(m, b.order_type ?? "dine_in", b.order_type ?? "dine_in", Number(b.total)));
  return out(m);
}

/** Tax slabs of a bill (older bills have none: one slab at the bill's average rate). */
export function slabsOf(b: Invoice) {
  if (b.tax_breakup?.length) return b.tax_breakup;
  const taxable = r2(Number(b.total) - Number(b.tax) - Number(b.round_off ?? 0));
  return [{ rate: taxable > 0 ? Math.round((Number(b.tax) / taxable) * 1000) / 10 : 0, taxable, tax: Number(b.tax) }];
}

export type GstRow = { rate: number; bills: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number };

export function gstByRate(bills: Invoice[]): GstRow[] {
  const m = new Map<number, GstRow>();
  sales(bills).forEach((b) => {
    const inter = Number(b.igst ?? 0) > 0;
    slabsOf(b).forEach((s) => {
      const r = m.get(s.rate) ?? { rate: s.rate, bills: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 };
      r.bills++;
      r.taxable += s.taxable;
      r.tax += s.tax;
      if (inter) r.igst += s.tax;
      else { r.cgst += s.tax / 2; r.sgst += s.tax / 2; }
      m.set(s.rate, r);
    });
  });
  return [...m.values()].map((r) => ({ ...r, taxable: r2(r.taxable), cgst: r2(r.cgst), sgst: r2(r.sgst), igst: r2(r.igst), tax: r2(r.tax) })).sort((a, b) => a.rate - b.rate);
}

export type HsnRow = { hsn: string; desc: string; unit: string; qty: number; rate: number; taxable: number; cgst: number; sgst: number; igst: number; total: number };

/** HSN summary (GSTR-1 table 12): each slab's taxable value spread over its lines. */
export function hsnSummary(bills: Invoice[], store: Pick<Store, "tax_rate">): HsnRow[] {
  const m = new Map<string, HsnRow>();
  sales(bills).forEach((b) => {
    const inter = Number(b.igst ?? 0) > 0;
    const slabs = slabsOf(b);
    const gross = b.lines.map((l) => l.price * l.qty);
    slabs.forEach((s) => {
      const idx = b.lines.map((l, i) => ({ l, i })).filter(({ l }) => (b.tax_breakup?.length ? lineRate(l, store.tax_rate) === s.rate : true));
      const sum = idx.reduce((a, { i }) => a + gross[i], 0) || 1;
      idx.forEach(({ l, i }) => {
        const share = gross[i] / sum;
        const hsn = l.hsn || "";
        const key = `${hsn}|${s.rate}`;
        const r = m.get(key) ?? { hsn, desc: hsn ? l.name : "No HSN set", unit: (l.unit || "pcs").toUpperCase(), qty: 0, rate: s.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
        const tax = s.tax * share;
        r.qty += l.qty;
        r.taxable += s.taxable * share;
        if (inter) r.igst += tax;
        else { r.cgst += tax / 2; r.sgst += tax / 2; }
        r.total += s.taxable * share + tax;
        m.set(key, r);
      });
    });
  });
  return [...m.values()].map((r) => ({ ...r, qty: r2(r.qty), taxable: r2(r.taxable), cgst: r2(r.cgst), sgst: r2(r.sgst), igst: r2(r.igst), total: r2(r.total) })).sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
}

/** GSTR-1 B2B rows: bills with a customer GSTIN, one row per rate. */
export function gstr1B2b(bills: Invoice[], store: Store, stateCode: string) {
  const rows: (string | number)[][] = [];
  sales(bills).filter((b) => b.customer_gstin).forEach((b) => {
    const pos = (b.customer_gstin || stateCode).slice(0, 2);
    slabsOf(b).forEach((s) => rows.push([
      b.customer_gstin ?? "", b.customer_name, `${b.number}`, new Date(b.created_at).toLocaleDateString("en-GB").replace(/\//g, "-"), Number(b.total),
      pos, "N", "", "Regular B2B", "", s.rate, s.taxable, 0,
    ]));
  });
  return [["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"], ...rows];
}

/** GSTR-1 B2CS rows: bills to consumers, grouped by place of supply and rate. */
export function gstr1B2cs(bills: Invoice[], stateCode: string) {
  const m = new Map<string, { pos: string; rate: number; taxable: number }>();
  sales(bills).filter((b) => !b.customer_gstin).forEach((b) => {
    slabsOf(b).forEach((s) => {
      const k = `${stateCode}|${s.rate}`;
      const r = m.get(k) ?? { pos: stateCode, rate: s.rate, taxable: 0 };
      r.taxable += s.taxable;
      m.set(k, r);
    });
  });
  return [["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"], ...[...m.values()].map((r) => ["OE", r.pos, "", r.rate, r2(r.taxable), 0, ""])];
}

export function discounts(bills: Invoice[]) {
  return sales(bills).filter((b) => Number(b.discount) > 0).map((b) => ({ number: b.number, at: b.created_at, amount: Number(b.discount), reason: b.discount_reason || (b.coupon_code ? `Coupon ${b.coupon_code}` : ""), by: b.staff_name || "Owner", total: Number(b.total) }));
}

export function profit(bills: Invoice[], items: Item[]) {
  const rows = byItem(bills, items);
  const revenue = r2(rows.reduce((a, r) => a + r.amount, 0));
  const cogs = r2(rows.reduce((a, r) => a + (r.extra ?? 0), 0));
  const missing = rows.filter((r) => !(r.extra && r.extra > 0)).length;
  return { revenue, cogs, gross: r2(revenue - cogs), margin: revenue ? Math.round(((revenue - cogs) / revenue) * 1000) / 10 : 0, missing, rows };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tallyDate = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`; };

/**
 * Tally Prime / ERP 9 import file: one Sales voucher per bill.
 * Ledgers used (create them in Tally first, or rename here): Cash, UPI, Card,
 * Sundry Debtors (credit), Sales, Output CGST, Output SGST, Output IGST, Round Off, Discount.
 */
export function tallyXml(bills: Invoice[], company: string) {
  const ledger: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", due: "Sundry Debtors", online: "Online Payments", mixed: "Cash" };
  const entry = (name: string, amount: number) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${amount < 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${r2(amount).toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  const vouchers = sales(bills).map((b) => {
    const pays = b.payments?.length ? b.payments : [{ mode: b.payment_mode, amount: Number(b.total) }];
    const taxable = r2(Number(b.total) - Number(b.tax) - Number(b.round_off ?? 0));
    const lines = [
      ...pays.map((p) => entry(ledger[p.mode] ?? "Cash", -Number(p.amount))),
      entry("Sales", taxable),
      Number(b.cgst ?? 0) ? entry("Output CGST", Number(b.cgst)) : "",
      Number(b.sgst ?? 0) ? entry("Output SGST", Number(b.sgst)) : "",
      Number(b.igst ?? 0) ? entry("Output IGST", Number(b.igst)) : "",
      !b.cgst && !b.sgst && !b.igst && Number(b.tax) ? entry("Output GST", Number(b.tax)) : "",
      Number(b.round_off ?? 0) ? entry("Round Off", Number(b.round_off)) : "",
    ].join("");
    return `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${tallyDate(b.created_at)}</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${b.number}</VOUCHERNUMBER><PARTYLEDGERNAME>${esc(b.customer_name || "Cash")}</PARTYLEDGERNAME><NARRATION>${esc(`ZappShop bill #${b.number}${b.customer_gstin ? ` GSTIN ${b.customer_gstin}` : ""}`)}</NARRATION>${lines}</VOUCHER></TALLYMESSAGE>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA>${vouchers.join("")}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
}
