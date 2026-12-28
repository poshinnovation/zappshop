/**
 * Bill maths for the whole app: per-item GST rates, discount, service charge,
 * packaging / delivery charges, prices with or without GST, CGST + SGST (or IGST)
 * and rounding to the rupee. The database uses the same rules for customer orders.
 */
import type { Coupon, Invoice, Line, OrderType, Payment, PaymentMode, Store, StoreSettings, TaxSlab } from "./types";

export const GST_RATES = [0, 5, 12, 18, 28] as const;

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const money2 = r2;

export function settingsOf(store: Pick<Store, "settings">): StoreSettings {
  return store.settings ?? {};
}

/** Registered for GST = has a GSTIN. */
export function gstRegistered(store: Pick<Store, "settings">) {
  return !!settingsOf(store).gstin?.trim();
}

/**
 * Shops not registered for GST (and charging 0% GST) may hide or delete bills.
 * GST-registered shops must keep every bill (they can void a bill instead).
 */
export function canRemoveBill(store: Pick<Store, "settings">, inv: Pick<Invoice, "tax">) {
  return !gstRegistered(store) && !(Number(inv.tax) > 0);
}

/** Shop-level switch: no GSTIN and 0% default tax. */
export function zeroGstShop(store: Pick<Store, "settings" | "tax_rate">) {
  return !gstRegistered(store) && !(Number(store.tax_rate) > 0);
}

export type BillInput = {
  lines: Line[];
  /** Store default GST % (used for lines without their own rate, and for charges). */
  taxRate: number;
  inclusive?: boolean;
  interState?: boolean;
  discount?: number;
  /** % of the bill after discount. */
  serviceChargePct?: number;
  packaging?: number;
  delivery?: number;
  roundOff?: boolean;
};

export type BillCalc = {
  subtotal: number;
  discount: number;
  service_charge: number;
  packaging: number;
  delivery_charge: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  total: number;
  tax_breakup: TaxSlab[];
};

export const lineRate = (l: Pick<Line, "tax_rate">, fallback: number) => (l.tax_rate === undefined || l.tax_rate === null || Number.isNaN(Number(l.tax_rate)) ? Number(fallback) || 0 : Number(l.tax_rate));

export function computeBill(b: BillInput): BillCalc {
  const gross = b.lines.map((l) => (Number(l.price) || 0) * (Number(l.qty) || 0));
  const subtotal = r2(gross.reduce((s, g) => s + g, 0));
  const discount = r2(Math.min(Math.max(0, Number(b.discount) || 0), subtotal));
  const afterDisc = subtotal - discount;
  const service_charge = r2(afterDisc * Math.max(0, Number(b.serviceChargePct) || 0) / 100);
  const packaging = r2(Math.max(0, Number(b.packaging) || 0));
  const delivery_charge = r2(Math.max(0, Number(b.delivery) || 0));

  // Amount of each line after its share of the discount and service charge.
  const shares: { rate: number; amount: number }[] = b.lines.map((l, i) => {
    const part = subtotal > 0 ? gross[i] / subtotal : 0;
    return { rate: lineRate(l, b.taxRate), amount: gross[i] - discount * part + service_charge * part };
  });
  // Packaging / delivery are taxed at the store's default rate.
  if (packaging + delivery_charge > 0) shares.push({ rate: Number(b.taxRate) || 0, amount: packaging + delivery_charge });

  const byRate = new Map<number, number>();
  for (const s of shares) byRate.set(s.rate, (byRate.get(s.rate) ?? 0) + s.amount);
  const tax_breakup: TaxSlab[] = [...byRate.entries()]
    .sort((a, c) => a[0] - c[0])
    .map(([rate, amount]) => {
      const tax = b.inclusive ? r2(amount - amount / (1 + rate / 100)) : r2((amount * rate) / 100);
      return { rate, taxable: r2(b.inclusive ? amount - tax : amount), tax };
    });
  const tax = r2(tax_breakup.reduce((s, t) => s + t.tax, 0));
  const taxable = r2(tax_breakup.reduce((s, t) => s + t.taxable, 0));
  const raw = r2(taxable + tax);
  const total = b.roundOff ? Math.round(raw) : raw;
  const round_off = r2(total - raw);
  const cgst = b.interState ? 0 : r2(tax / 2);
  const sgst = b.interState ? 0 : r2(tax - cgst);
  const igst = b.interState ? tax : 0;
  return { subtotal, discount, service_charge, packaging, delivery_charge, taxable, tax, cgst, sgst, igst, round_off, total, tax_breakup: tax_breakup.filter((t) => t.taxable !== 0 || t.tax !== 0) };
}

/** Charges a bill of this order type gets from the store settings. */
export function chargesFor(store: Pick<Store, "settings">, type: OrderType = "dine_in") {
  const s = settingsOf(store);
  return {
    serviceChargePct: type === "dine_in" ? Number(s.serviceCharge) || 0 : 0,
    packaging: type === "dine_in" ? 0 : Number(s.packagingCharge) || 0,
    delivery: type === "delivery" ? Number(s.deliveryCharge) || 0 : 0,
  };
}

/** Full bill for a store, with its settings (GST included or not, rounding, charges). */
export function storeBill(store: Pick<Store, "settings" | "tax_rate">, lines: Line[], o: { type?: OrderType; discount?: number; noService?: boolean; interState?: boolean; extraCharges?: boolean } = {}) {
  const s = settingsOf(store);
  const c = o.extraCharges === false ? { serviceChargePct: 0, packaging: 0, delivery: 0 } : chargesFor(store, o.type);
  return computeBill({
    lines,
    taxRate: store.tax_rate,
    inclusive: !!s.taxInclusive,
    interState: o.interState ?? !!s.interState,
    discount: o.discount,
    serviceChargePct: o.noService ? 0 : c.serviceChargePct,
    packaging: c.packaging,
    delivery: c.delivery,
    roundOff: !!s.roundOff,
  });
}

/** Discount a coupon gives on a bill subtotal (0 when it doesn't apply), with the reason when it doesn't. */
export function couponDiscount(c: Coupon | null | undefined, subtotal: number): { amount: number; error?: string } {
  if (!c) return { amount: 0 };
  if (!c.active) return { amount: 0, error: "This coupon is switched off" };
  if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) return { amount: 0, error: "This coupon has expired" };
  if (c.max_uses > 0 && c.used >= c.max_uses) return { amount: 0, error: "This coupon has been fully used" };
  if (subtotal < (c.min_bill || 0)) return { amount: 0, error: `Needs a bill of at least ₹${c.min_bill}` };
  let amt = c.kind === "percent" ? (subtotal * c.value) / 100 : c.value;
  if (c.kind === "percent" && c.max_discount > 0) amt = Math.min(amt, c.max_discount);
  return { amount: r2(Math.min(amt, subtotal)) };
}

/** Loyalty points a bill earns (paid part only, not the part on credit). */
export function pointsEarned(store: Pick<Store, "settings">, paidAmount: number) {
  const l = settingsOf(store).loyalty;
  if (!l?.enabled || !(l.earnPer100 > 0)) return 0;
  return Math.floor((Math.max(0, paidAmount) / 100) * l.earnPer100);
}

/** One payment mode for the invoice row from its payments. */
export function modeOf(payments: Payment[]): PaymentMode {
  const used = payments.filter((p) => p.amount > 0);
  if (!used.length) return "cash";
  if (used.length === 1) return used[0].mode;
  return "mixed";
}

/** Money still owed on a bill (paid on credit). */
export const dueOf = (inv: Pick<Invoice, "payments" | "payment_mode" | "total">) =>
  inv.payments?.length ? r2(inv.payments.filter((p) => p.mode === "due").reduce((s, p) => s + p.amount, 0)) : inv.payment_mode === "due" ? inv.total : 0;

/** Valid Indian GSTIN pattern (15 characters). */
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const isGstin = (s: string) => GSTIN_RE.test(s.trim().toUpperCase());

/** Units that can be sold in fractions (1.25 kg). */
export const LOOSE_UNITS = ["kg", "g", "l", "ml", "m"];
export const isLoose = (unit?: string) => LOOSE_UNITS.includes((unit ?? "").toLowerCase());

/** Quantity as shown on bills: 2, 1.25 kg, 500 g. */
export function qtyLabel(l: Pick<Line, "qty" | "unit">) {
  const q = Math.round(Number(l.qty) * 1000) / 1000;
  return isLoose(l.unit) ? `${q} ${l.unit}` : String(q);
}
