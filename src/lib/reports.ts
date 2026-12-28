/**
 * Sales reports from bills: summary, items, categories, hours, days, GST
 * (rate-wise, HSN, GSTR-1 B2B / B2CS), payments, discounts, voids, staff,
 * channels and profit. Pure functions: the page loads bills and items once.
 */

import { dueOf, lineRate } from "./gst";
import type { Category, Expense, Invoice, Item, Store } from "./types";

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
  const ledger: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", due: "Sundry Debtors", online: "Online Payments", mixed: "Cash", wallet: "Customer Advances", gift: "Gift Cards Outstanding" };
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

/* ------------------------------------------------------------------ */
/* GST e-invoice JSON (NIC schema 1.1) for B2B bills                   */
/* ------------------------------------------------------------------ */

const UQC: Record<string, string> = { pcs: "NOS", kg: "KGS", g: "GMS", l: "LTR", ml: "MLT", dozen: "DOZ", box: "BOX", pack: "PAC", plate: "NOS", m: "MTR" };
const pinOf = (s?: string) => Number((s ?? "").match(/\b\d{6}\b/)?.[0] ?? 0);
const dmy = (iso: string) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };

type BuyerInfo = { gstin: string; name: string; address?: string; pin?: string };

/**
 * E-invoice JSON for the government portal (IRP): one document per B2B bill,
 * in the format of the GST e-invoice bulk upload. Bills missing details are listed in `missing`.
 */
export function eInvoices(bills: Invoice[], store: Store, buyers: BuyerInfo[]) {
  const s = store.settings ?? {};
  const seller = { gstin: (s.gstin ?? "").toUpperCase(), name: s.legalName || store.name, addr: store.address || "", city: s.city || "", pin: Number(s.pin) || pinOf(store.address) };
  const missing: string[] = [];
  if (!seller.gstin) missing.push("Your GSTIN (Settings → GST & billing)");
  if (!seller.addr || seller.addr.length < 3) missing.push("Your shop address (Settings)");
  if (!seller.pin) missing.push("Your PIN code (Settings → GST & billing)");
  if (!seller.city) missing.push("Your city (Settings → GST & billing)");
  const docs = sales(bills).filter((b) => b.customer_gstin).map((b) => {
    const buyer = buyers.find((x) => x.gstin.toUpperCase() === (b.customer_gstin ?? "").toUpperCase());
    const bpin = Number(buyer?.pin) || pinOf(buyer?.address);
    if (!buyer?.address || !bpin) missing.push(`Bill #${b.number}: address and PIN of ${b.customer_gstin} (Customers → edit)`);
    const inter = Number(b.igst ?? 0) > 0;
    const gross = b.lines.map((l) => l.price * l.qty);
    const items: Record<string, unknown>[] = [];
    slabsOf(b).forEach((slab) => {
      const idx = b.lines.map((l, i) => ({ l, i })).filter(({ l }) => (b.tax_breakup?.length ? lineRate(l, store.tax_rate) === slab.rate : true));
      const sum = idx.reduce((a, { i }) => a + gross[i], 0) || 1;
      idx.forEach(({ l, i }) => {
        const share = gross[i] / sum;
        const ass = r2(slab.taxable * share);
        const tax = r2(slab.tax * share);
        const service = !l.hsn || l.hsn.startsWith("99");
        items.push({
          SlNo: String(items.length + 1),
          PrdDesc: l.name.slice(0, 300),
          IsServc: service ? "Y" : "N",
          HsnCd: l.hsn || "996331",
          Qty: r2(l.qty),
          Unit: service ? "OTH" : UQC[(l.unit || "pcs").toLowerCase()] ?? "OTH",
          UnitPrice: r2(ass / (l.qty || 1)),
          TotAmt: ass,
          Discount: 0,
          AssAmt: ass,
          GstRt: slab.rate,
          IgstAmt: inter ? tax : 0,
          CgstAmt: inter ? 0 : r2(tax / 2),
          SgstAmt: inter ? 0 : r2(tax - r2(tax / 2)),
          TotItemVal: r2(ass + tax),
        });
      });
    });
    const st = seller.gstin.slice(0, 2);
    const bst = (b.customer_gstin ?? "").slice(0, 2);
    return {
      Version: "1.1",
      TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N", IgstOnIntra: "N" },
      DocDtls: { Typ: "INV", No: String(b.number).slice(0, 16), Dt: dmy(b.created_at) },
      SellerDtls: { Gstin: seller.gstin, LglNm: seller.name.slice(0, 100), Addr1: seller.addr.slice(0, 100), Loc: seller.city.slice(0, 50), Pin: seller.pin, Stcd: st },
      BuyerDtls: { Gstin: (b.customer_gstin ?? "").toUpperCase(), LglNm: (buyer?.name || b.customer_name || "Buyer").slice(0, 100), Pos: bst, Addr1: (buyer?.address || "").slice(0, 100), Loc: (buyer?.address || "").split(",").pop()?.trim().slice(0, 50) || "", Pin: bpin, Stcd: bst },
      ItemList: items,
      ValDtls: {
        AssVal: r2(items.reduce((a, x) => a + Number(x.AssAmt), 0)),
        CgstVal: r2(items.reduce((a, x) => a + Number(x.CgstAmt), 0)),
        SgstVal: r2(items.reduce((a, x) => a + Number(x.SgstAmt), 0)),
        IgstVal: r2(items.reduce((a, x) => a + Number(x.IgstAmt), 0)),
        Discount: 0,
        OthChrg: 0,
        RndOffAmt: r2(Number(b.round_off ?? 0)),
        TotInvVal: r2(Number(b.total)),
      },
    };
  });
  return { docs, missing: [...new Set(missing)] };
}

/* ------------------------------------------------------------------ */
/* Profit & loss, payout matching                                      */
/* ------------------------------------------------------------------ */

/** Profit & loss: sales before tax − cost of items − channel commission − expenses. */
export function pnl(bills: Invoice[], items: Item[], expenses: Expense[]) {
  const p = profit(bills, items);
  const commission = r2(sales(bills).reduce((a, b) => a + Number(b.commission || 0), 0));
  const cats = new Map<string, number>();
  for (const e of expenses) cats.set(e.category || "Other", (cats.get(e.category || "Other") ?? 0) + Number(e.amount));
  const byCat = [...cats.entries()].map(([label, amount]) => ({ label, amount: r2(amount) })).sort((a, b) => b.amount - a.amount);
  const spent = r2(byCat.reduce((a, x) => a + x.amount, 0));
  const net = r2(p.gross - commission - spent);
  return { ...p, commission, expenses: spent, byCat, net, netMargin: p.revenue ? Math.round((net / p.revenue) * 1000) / 10 : 0 };
}

/** Simple CSV parser (quoted cells, commas, new lines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((x) => x.some((c) => c.trim()));
}

/** Best guess of the order-id and payout columns of an aggregator payout file. */
export function guessPayoutColumns(head: string[]) {
  const h = head.map((x) => x.trim().toLowerCase());
  const find = (tests: RegExp[]) => { for (const t of tests) { const i = h.findIndex((x) => t.test(x)); if (i >= 0) return i; } return -1; };
  return {
    ref: find([/order.?id/, /order.?no/, /order.?number/, /^order$/, /\bid\b/]),
    amount: find([/net.?payout/, /payout/, /settle/, /net.?amount/, /net.?receiv/, /amount/]),
  };
}

const keyOf = (s: string) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();
const money = (s: string) => Number(String(s).replace(/[₹,\s]/g, "").replace(/^\((.*)\)$/, "-$1")) || 0;

export type PayoutMatch = { ref: string; bill: number | null; expected: number; paid: number; diff: number };

/**
 * Match an aggregator's payout file to this channel's bills.
 * refs: order id → the aggregator's order id (and our order number) for bills made from orders.
 */
export function matchPayouts(rows: string[][], col: { ref: number; amount: number }, bills: Invoice[], channel: string, refs: Record<string, { ext: string; number: number }>) {
  const mine = sales(bills).filter((b) => (b.source ?? "").toLowerCase() === channel.toLowerCase());
  const byKey = new Map<string, Invoice>();
  for (const b of mine) {
    byKey.set(keyOf(String(b.number)), b);
    for (const id of b.order_ids ?? []) {
      const r = refs[id];
      if (r?.ext) byKey.set(keyOf(r.ext), b);
      if (r?.number) byKey.set(keyOf(String(r.number)), b);
    }
    for (const m of (b.note ?? "").match(/[A-Za-z0-9-]{5,}/g) ?? []) byKey.set(keyOf(m), b);
  }
  const used = new Set<string>();
  const matched: PayoutMatch[] = [];
  const unknown: PayoutMatch[] = [];
  for (const r of rows) {
    const ref = (r[col.ref] ?? "").trim();
    if (!ref) continue;
    const paid = r2(money(r[col.amount] ?? ""));
    const b = byKey.get(keyOf(ref));
    if (!b) { unknown.push({ ref, bill: null, expected: 0, paid, diff: paid }); continue; }
    const expected = r2(Number(b.total) - Number(b.commission || 0));
    used.add(b.id);
    matched.push({ ref, bill: b.number, expected, paid, diff: r2(paid - expected) });
  }
  const missing = mine.filter((b) => !used.has(b.id)).map((b) => ({ ref: "", bill: b.number, expected: r2(Number(b.total) - Number(b.commission || 0)), paid: 0, diff: -r2(Number(b.total) - Number(b.commission || 0)) }));
  const t = (xs: PayoutMatch[], k: "expected" | "paid") => r2(xs.reduce((a, x) => a + x[k], 0));
  return { matched, unknown, missing, expected: t([...matched, ...missing], "expected"), paid: t([...matched, ...unknown], "paid"), short: matched.filter((m) => m.diff < -1) };
}
