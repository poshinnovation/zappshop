"use client";

/** Demo mode storage: the whole database lives in this browser (localStorage). */
import { buildSeed, type DemoDB } from "./seed";
import type { Invoice, StockMove } from "./types";

export const DB_KEY = "zappshop-demo-db-v1";
export const SESSION_KEY = "zappshop-demo-session";
export const IMPERSONATE_KEY = "zappshop-impersonate";
export const CHANGE_EVENT = "zappshop-change";

/* ------------------------------------------------------------------ */
/* Demo storage                                                        */
/* ------------------------------------------------------------------ */

export function load(): DemoDB {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoDB;
    } catch {
      /* fall through and reseed */
    }
  }
  const db = buildSeed();
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  return db;
}

export function save(db: DemoDB) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new Error("Browser storage is full. Use smaller images or connect Supabase.");
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function mutate<T>(fn: (db: DemoDB) => T): T {
  const db = load();
  const out = fn(db);
  save(db);
  return out;
}

export function demoUserId() {
  return localStorage.getItem(SESSION_KEY);
}


/* ------------------------------------------------------------------ */
/* Demo copies of the database rules (supabase/015_pos_suite.sql)      */
/* ------------------------------------------------------------------ */


const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));
export const normPhone = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
const dueOfPayments = (inv: Pick<Invoice, "payments">) => (inv.payments ?? []).filter((p) => p.mode === "due").reduce((s, p) => s + Number(p.amount), 0);

/** Name of the person signed in (demo). */
export function demoActor(db: DemoDB, storeId: string) {
  const me = db.profiles.find((p) => p.id === demoUserId());
  if (!me) return "Kitchen / customer";
  const staff = (db.staff ?? []).find((s) => s.store_id === storeId && s.active && s.email.toLowerCase() === me.email.toLowerCase());
  return staff ? staff.name || staff.email : me.full_name || "Owner";
}

export function demoAudit(db: DemoDB, storeId: string, action: string, detail: Record<string, unknown>) {
  db.audit_log = db.audit_log ?? [];
  db.audit_log.unshift({ id: newId(), store_id: storeId, actor: demoActor(db, storeId), action, detail, created_at: new Date().toISOString() });
  db.audit_log = db.audit_log.slice(0, 2000);
}

/** Apply one stock change (same as the stock_moves trigger). */
export function demoStockMove(db: DemoDB, m: Omit<StockMove, "id" | "created_at">) {
  db.stock_moves = db.stock_moves ?? [];
  db.stock_moves.unshift({ ...m, id: newId(), created_at: new Date().toISOString() });
  if (m.item_id) {
    const it = db.items.find((i) => i.id === m.item_id);
    if (it) {
      const before = Number(it.stock ?? 0);
      it.stock = Math.round((before + m.qty) * 1000) / 1000;
      if (it.track_stock && it.stock <= 0) it.available = false;
      else if (it.track_stock && before <= 0 && it.stock > 0) it.available = true;
    }
  } else if (m.ingredient_id) {
    const g = (db.ingredients ?? []).find((x) => x.id === m.ingredient_id);
    if (g) g.stock = Math.round((Number(g.stock) + m.qty) * 1000) / 1000;
  }
}

/** What a bill does to stock, the customer's account and coupons (sign -1 undoes it). */
export function demoInvoiceEffects(db: DemoDB, inv: Invoice, sign: 1 | -1) {
  for (const l of inv.lines ?? []) {
    if (!l.item_id) continue;
    const it = db.items.find((i) => i.id === l.item_id && i.store_id === inv.store_id);
    if (!it) continue;
    if (it.track_stock) demoStockMove(db, { store_id: inv.store_id, item_id: it.id, ingredient_id: null, qty: -sign * l.qty, reason: sign > 0 ? "sale" : "sale undone", ref: `Bill #${inv.number}` });
    for (const r of it.recipe ?? []) {
      if ((db.ingredients ?? []).some((g) => g.id === r.ingredient_id && g.store_id === inv.store_id)) {
        demoStockMove(db, { store_id: inv.store_id, item_id: null, ingredient_id: r.ingredient_id, qty: -sign * l.qty * Number(r.qty), reason: sign > 0 ? `used in ${it.name}` : `returned: ${it.name}`, ref: `Bill #${inv.number}` });
      }
    }
  }
  const phone = normPhone(inv.customer_phone);
  if (phone.length === 10) {
    db.customers = db.customers ?? [];
    let c = db.customers.find((x) => x.store_id === inv.store_id && x.phone === phone);
    if (!c) {
      c = { id: newId(), store_id: inv.store_id, phone, name: inv.customer_name ?? "", email: "", birthday: null, gstin: inv.customer_gstin ?? "", notes: "", visits: 0, spent: 0, points: 0, due: 0, last_visit: null, created_at: new Date().toISOString() };
      db.customers.push(c);
    }
    if (!c.name && inv.customer_name) c.name = inv.customer_name;
    if (!c.gstin && inv.customer_gstin) c.gstin = inv.customer_gstin;
    c.visits = Math.max(0, c.visits + sign);
    c.spent = Math.max(0, Math.round((c.spent + sign * inv.total) * 100) / 100);
    c.points = Math.max(0, c.points + sign * ((inv.points_earned ?? 0) - (inv.points_redeemed ?? 0)));
    c.due = Math.max(0, Math.round((c.due + sign * dueOfPayments(inv)) * 100) / 100);
    if (sign > 0) c.last_visit = inv.created_at;
  }
  if (inv.coupon_code) {
    const cp = (db.coupons ?? []).find((x) => x.store_id === inv.store_id && x.code.toUpperCase() === inv.coupon_code!.toUpperCase());
    if (cp) cp.used = Math.max(0, cp.used + sign);
  }
}

export const demoGstRegistered = (db: DemoDB, storeId: string) => !!db.stores.find((s) => s.id === storeId)?.settings?.gstin?.trim();
