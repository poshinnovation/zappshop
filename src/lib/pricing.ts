/**
 * Happy hours, menu timings and membership discounts. The database applies the
 * same rules to orders from the customer's phone (supabase/017_growth.sql).
 */
import type { Category, Customer, MembershipPlan, StoreSettings } from "./types";

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** "HH:MM" window; to before from runs past midnight; empty = always. */
export function inWindow(from: string | undefined, to: string | undefined, at = new Date()) {
  if (!from || !to || from === to) return true;
  const now = hhmm(at);
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** Discount % running now for an item's category (the biggest one if several overlap). */
export function happyPct(s: StoreSettings, categoryId: string | null | undefined, at = new Date()) {
  let best = 0;
  for (const h of s.happyHours ?? []) {
    if (h.active === false || !(h.pct > 0)) continue;
    if (h.days?.length && !h.days.includes(at.getDay())) continue;
    if (!inWindow(h.from, h.to, at)) continue;
    if (h.cats?.length && !h.cats.includes(categoryId ?? "")) continue;
    best = Math.max(best, h.pct);
  }
  return Math.min(90, best);
}

/** Price after the happy-hour discount running now. */
export function priceNow(s: StoreSettings, item: { category_id?: string | null }, base: number, at = new Date()) {
  const p = happyPct(s, item.category_id, at);
  return p > 0 ? Math.round(base * (1 - p / 100) * 100) / 100 : base;
}

/** The happy hour running now (for a banner), if any. */
export const happyNow = (s: StoreSettings, at = new Date()) =>
  (s.happyHours ?? []).find((h) => h.active !== false && h.pct > 0 && (!h.days?.length || h.days.includes(at.getDay())) && inWindow(h.from, h.to, at));

/** Is this category served right now (menu timings)? */
export const catOpen = (s: StoreSettings, categoryId: string | null | undefined, at = new Date()) => {
  const w = categoryId ? s.catHours?.[categoryId] : undefined;
  return !w || inWindow(w.from, w.to, at);
};

export const catHoursLabel = (s: StoreSettings, c: Pick<Category, "id">) => {
  const w = s.catHours?.[c.id];
  return w?.from && w?.to ? `${fmt(w.from)} – ${fmt(w.to)}` : "";
};

export function fmt(t: string) {
  const [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const hh = h % 12 || 12;
  return m ? `${hh}:${String(m).padStart(2, "0")}${ap}` : `${hh}${ap}`;
}

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The customer's membership plan if it is still running. */
export function memberPlan(s: StoreSettings, c: Pick<Customer, "member_plan" | "member_until"> | null | undefined): MembershipPlan | null {
  if (!c?.member_plan || !c.member_until || new Date(c.member_until).getTime() < Date.now()) return null;
  return (s.memberships ?? []).find((p) => p.id === c.member_plan) ?? null;
}
