import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { computeBill } from "./gst";
import type { ChosenAddon, Item, Line, PlanId, Variant, StoreSettings } from "./types";
import { priceNow } from "./pricing";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** ₹1,250 or ₹472.50 (paise always shown as two digits when there are any). */
export function inr(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const whole = Number.isInteger(v);
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Subtotal, GST and total of lines (each line may have its own GST rate). */
export function totals(lines: Line[], taxRate: number, discount = 0, inclusive = false) {
  const b = computeBill({ lines, taxRate, discount, inclusive });
  return { subtotal: b.subtotal, tax: b.tax, total: b.total };
}

export function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function daysUntil(iso: string) {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

export function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export const PLANS: Record<
  PlanId,
  { name: string; price: number; items: number; tables: number; features: string[] }
> = {
  /** No paid plan (new store, or plan ended): the dashboard is locked until a plan is bought. */
  free: {
    name: "No plan",
    price: 0,
    items: 0,
    tables: 0,
    features: [],
  },
  starter: {
    name: "Starter",
    price: 999,
    items: 200,
    tables: 5,
    features: ["QR menu & store website", "200 menu items", "5 QR codes", "Live orders & kitchen screen", "Quick Bill + WhatsApp bills"],
  },
  pro: {
    name: "Pro",
    price: 1499,
    items: Infinity,
    tables: Infinity,
    features: ["Everything in Starter", "Unlimited QR codes", "Unlimited menu items", "Staff accounts (coming soon)", "Advanced reports (coming soon)", "Custom domain (coming soon)"],
  },
};

/* ------------------------------------------------------------------ */
/* Billing periods: monthly, every 6 months, yearly (all on autopay)    */
/* ------------------------------------------------------------------ */

export type Period = "monthly" | "half" | "yearly";
export const PERIOD_IDS: Period[] = ["monthly", "half", "yearly"];
export const PERIODS: Record<Period, { label: string; per: string; every: string; months: number }> = {
  monthly: { label: "Monthly", per: "month", every: "every month", months: 1 },
  half: { label: "6 months", per: "6 months", every: "every 6 months", months: 6 },
  yearly: { label: "Yearly", per: "year", every: "every year", months: 12 },
};
export const isPeriod = (p: unknown): p is Period => p === "monthly" || p === "half" || p === "yearly";

/**
 * What each plan costs per billing period (rupees). Change prices only here:
 * every page, the checkout and autopay use these.
 * Pro yearly stays under ₹15,000 so UPI AutoPay / card autopay renews it without
 * asking the customer to approve the charge (Indian e-mandate limit).
 */
export const PLAN_PRICES: Record<Exclude<PlanId, "free">, Record<Period, number>> = {
  starter: { monthly: 999, half: 5499, yearly: 10499 },
  pro: { monthly: 1499, half: 8299, yearly: 14999 },
};

/** Price of a plan for a period. */
export function planPrice(plan: PlanId, period: Period = "monthly") {
  return plan === "free" ? 0 : PLAN_PRICES[plan][period];
}

/** How much a longer period saves compared with paying monthly. */
export function periodSaving(plan: PlanId, period: Period) {
  if (plan === "free" || period === "monthly") return { amount: 0, percent: 0, full: planPrice(plan, period) };
  const full = PLAN_PRICES[plan].monthly * PERIODS[period].months;
  const amount = full - PLAN_PRICES[plan][period];
  return { amount, percent: Math.round((amount / full) * 100), full };
}

/** Only real bill lines (drops empty/broken entries that would show as "null × null"). */
export function cleanLines(lines: unknown): Line[] {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l): l is Line => !!l && typeof l === "object" && typeof (l as Line).name === "string" && (l as Line).name.trim() !== "" && Number((l as Line).qty) > 0)
    .map((l) => ({ ...l, qty: Number(l.qty), price: Number(l.price) || 0 }));
}

/** Valid sizes of an item (empty = single price). */
export function variantsOf(it: Pick<Item, "variants">): Variant[] {
  return (Array.isArray(it.variants) ? it.variants : []).filter((v) => v && v.name?.trim() && Number(v.price) >= 0).map((v) => ({ name: v.name.trim(), price: Number(v.price) }));
}

/** "₹199" or "from ₹199" for items with sizes. */
export function priceLabel(it: Pick<Item, "price" | "variants">) {
  const v = variantsOf(it);
  if (v.length <= 1) return inr(v[0]?.price ?? it.price);
  return `from ${inr(Math.min(...v.map((x) => x.price)))}`;
}

/** Same item + same size = same cart line. */
export const lineKey = (l: Pick<Line, "item_id" | "variant" | "name" | "addons" | "note">) => `${l.item_id ?? l.name}::${l.variant ?? ""}::${(l.addons ?? []).map((a) => a.name).join("+")}::${l.note ?? ""}`;

/** Cart line for an item, with the chosen size if any. With the store's settings, happy-hour prices apply. */
export function lineFor(it: Pick<Item, "id" | "name" | "price"> & Partial<Pick<Item, "tax_rate" | "hsn" | "unit" | "station" | "category_id" | "combo">>, v?: Variant | null, addons: ChosenAddon[] = [], settings?: StoreSettings): Line {
  const extra = addons.reduce((s, a) => s + (Number(a.price) || 0), 0);
  const base: Line = v ? { item_id: it.id, name: `${it.name} (${v.name})`, price: v.price, qty: 1, variant: v.name } : { item_id: it.id, name: it.name, price: it.price, qty: 1 };
  if (settings) base.price = priceNow(settings, it, base.price);
  if (it.combo?.length) base.combo = it.combo.map((c) => ({ name: c.name, qty: Number(c.qty) || 1 }));
  if (addons.length) {
    base.addons = addons;
    base.price = Math.round((base.price + extra) * 100) / 100;
  }
  if (it.tax_rate !== undefined && it.tax_rate !== null) base.tax_rate = Number(it.tax_rate);
  if (it.hsn) base.hsn = it.hsn;
  if (it.unit && it.unit !== "pcs") base.unit = it.unit;
  if (it.station) base.station = it.station;
  return base;
}

/** Extra time after a paid plan ends before limits drop (covers a late autopay charge). */
export const PLAN_GRACE_DAYS = 2;

/** The plan a store can use right now: a paid plan past its end date (plus grace) counts as Free. */
export function activePlan(store: { plan: PlanId; plan_expires_at: string | null }): PlanId {
  if (store.plan === "free" || !store.plan_expires_at) return store.plan;
  return new Date(store.plan_expires_at).getTime() + PLAN_GRACE_DAYS * 86400000 > Date.now() ? store.plan : "free";
}

/** Whole days from now until a date (negative once it has passed). */
export function daysLeft(iso: string | null) {
  return iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000) : 0;
}

/** What a QR "spot" is called for each business: table, room, chair or counter. */
export function spotFor(type: string) {
  if (type === "hotel") return { noun: "room", Noun: "Room", prefix: "R", example: "101" };
  if (type === "salon") return { noun: "chair", Noun: "Chair", prefix: "C", example: "C3" };
  if (type === "retail" || type === "grocery" || type === "pharmacy" || type === "other")
    return { noun: "counter", Noun: "Counter", prefix: "", example: "2" };
  return { noun: "table", Noun: "Table", prefix: "T", example: "T7" };
}

/**
 * Phone number in international form for WhatsApp / SMS links (digits only).
 * Indian 10-digit numbers get 91 in front; "0" or "+91" prefixes are handled.
 * Returns "" when it does not look like a phone number.
 */
export function intlPhone(raw: string | null | undefined): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) return "91" + d;
  if (d.length >= 11 && d.length <= 15) return d;
  return "";
}

/** UPI payment link (opens GPay/PhonePe/Paytm on phones; also used for pay QR codes). */
export function upiLink(upiId: string, payee: string, amount: number, note: string) {
  return `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(payee)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
}

export const BUSINESS_TYPES: { id: string; label: string; emoji: string }[] = [
  { id: "restaurant", label: "Restaurant", emoji: "🍽️" },
  { id: "cafe", label: "Café", emoji: "☕" },
  { id: "hotel", label: "Hotel", emoji: "🏨" },
  { id: "retail", label: "Retail shop", emoji: "🛍️" },
  { id: "grocery", label: "Grocery / Kirana", emoji: "🛒" },
  { id: "salon", label: "Salon & spa", emoji: "💇" },
  { id: "pharmacy", label: "Pharmacy", emoji: "💊" },
  { id: "other", label: "Other", emoji: "✨" },
];

/** Resize an image file in the browser and return a compact JPEG data URL. */
export function fileToDataUrl(file: File, max = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
