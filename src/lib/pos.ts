"use client";

/**
 * Data for the POS features added in supabase/015_pos_suite.sql: staff,
 * customers, coupons, inventory, reservations, waiter calls, feedback, audit
 * log, attendance, bill void / hide / delete, API key and webhooks.
 * Works in demo mode (browser storage) and live mode (Supabase), like api.ts.
 */

import { DB_UPDATE, listCategories, listItems, normInvoice, saveCategory, saveItem } from "./api";
import { IS_DEMO } from "./config";
import { demoActor, demoAudit, demoGstRegistered, demoInvoiceEffects, demoStockMove, demoUserId, load, mutate, normPhone } from "./demo-db";
import type { DemoDB } from "./seed";
import { supabase } from "./supabase";
import type {
  Attendance,
  AuditEntry,
  Coupon,
  Customer,
  Expense,
  Feedback,
  GiftCard,
  MoneyIn,
  Ingredient,
  Invoice,
  Payment,
  Purchase,
  Reservation,
  ServiceRequest,
  StaffMember,
  StockMove,
  Task,
  TaskLog,
  Vendor,
} from "./types";
import { uid } from "./utils";

type Rows = {
  staff: StaffMember;
  customers: Customer;
  coupons: Coupon;
  ingredients: Ingredient;
  vendors: Vendor;
  purchases: Purchase;
  stock_moves: StockMove;
  reservations: Reservation;
  feedback: Feedback;
  service_requests: ServiceRequest;
  audit_log: AuditEntry;
  attendance: Attendance;
  tasks: Task;
  task_logs: TaskLog;
  expenses: Expense;
  gift_cards: GiftCard;
  money_in: MoneyIn;
};
type Coll = keyof Rows;
const TABLE: Record<Coll, string> = {
  staff: "store_staff", customers: "customers", coupons: "coupons", ingredients: "ingredients", vendors: "vendors", purchases: "purchases",
  stock_moves: "stock_moves", reservations: "reservations", feedback: "feedback", service_requests: "service_requests", audit_log: "audit_log", attendance: "attendance",
  tasks: "tasks", task_logs: "task_logs", expenses: "expenses", gift_cards: "gift_cards", money_in: "money_in",
};
const DATE_COL: Partial<Record<Coll, string>> = { reservations: "at", attendance: "clock_in" };

function fail(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (/relation .* does not exist|schema cache|PGRST20[25]|Could not find the (table|function)/i.test(`${error.message} ${error.code ?? ""}`)) throw new Error(DB_UPDATE);
  throw new Error(error.message);
}

const coll = <C extends Coll>(db: DemoDB, c: C): Rows[C][] => {
  const d = db as unknown as Record<string, Rows[C][] | undefined>;
  d[c] = d[c] ?? [];
  return d[c]!;
};

type ListOpts = { from?: Date; to?: Date; limit?: number; ascending?: boolean; where?: Record<string, string | boolean> };

async function listRows<C extends Coll>(c: C, storeId: string, o: ListOpts = {}): Promise<Rows[C][]> {
  const dateCol = DATE_COL[c] ?? "created_at";
  if (IS_DEMO) {
    const rows = coll(load(), c).filter((r) => {
      const row = r as unknown as Record<string, unknown>;
      if (row.store_id !== storeId) return false;
      const t = new Date(String(row[dateCol] ?? "")).getTime();
      if (o.from && t < o.from.getTime()) return false;
      if (o.to && t >= o.to.getTime()) return false;
      return Object.entries(o.where ?? {}).every(([k, v]) => row[k] === v);
    });
    rows.sort((a, b) => {
      const x = String((a as unknown as Record<string, unknown>)[dateCol] ?? "");
      const y = String((b as unknown as Record<string, unknown>)[dateCol] ?? "");
      return o.ascending ? x.localeCompare(y) : y.localeCompare(x);
    });
    return o.limit ? rows.slice(0, o.limit) : rows;
  }
  let q = supabase().from(TABLE[c]).select("*").eq("store_id", storeId);
  if (o.from) q = q.gte(dateCol, o.from.toISOString());
  if (o.to) q = q.lt(dateCol, o.to.toISOString());
  for (const [k, v] of Object.entries(o.where ?? {})) q = q.eq(k, v);
  const { data, error } = await q.order(dateCol, { ascending: !!o.ascending }).limit(o.limit ?? 5000);
  fail(error);
  return (data ?? []) as Rows[C][];
}

async function saveRow<C extends Coll>(c: C, row: Partial<Rows[C]> & { store_id: string }): Promise<Rows[C]> {
  const given = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
  const isNew = !(row as { id?: string }).id;
  const full = { ...(isNew ? { created_at: new Date().toISOString() } : {}), ...given, id: (row as { id?: string }).id ?? uid() } as unknown as Rows[C];
  if (IS_DEMO) {
    return mutate((db) => {
      const rows = coll(db, c);
      const i = rows.findIndex((r) => (r as { id: string }).id === (full as { id: string }).id);
      if (i >= 0) rows[i] = { ...rows[i], ...full };
      else rows.push(full);
      return i >= 0 ? rows[i] : full;
    });
  }
  const { data, error } = await supabase().from(TABLE[c]).upsert(full).select().single();
  if (error?.message.includes("duplicate")) throw new Error("That already exists.");
  fail(error);
  return data as Rows[C];
}

async function deleteRow(c: Coll, id: string) {
  if (IS_DEMO) {
    mutate((db) => {
      const rows = coll(db, c);
      const i = rows.findIndex((r) => (r as { id: string }).id === id);
      if (i >= 0) rows.splice(i, 1);
    });
    return;
  }
  const { error } = await supabase().from(TABLE[c]).delete().eq("id", id);
  fail(error);
}

const num = <T extends object>(rows: T[], keys: (keyof T)[]) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, Number(r[k] ?? 0)])) }) as T);

/* ------------------------------------------------------------------ */
/* Staff                                                               */
/* ------------------------------------------------------------------ */

export const listStaff = (storeId: string) => listRows("staff", storeId, { ascending: true });
export async function saveStaff(row: Partial<StaffMember> & { store_id: string }) {
  const email = (row.email ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter the staff member's email address");
  if (IS_DEMO && load().staff?.some((s) => s.store_id === row.store_id && s.email === email && s.id !== row.id)) throw new Error("This email is already in your staff list.");
  return saveRow("staff", { active: true, perms: [], name: "", role: "cashier", ...row, email });
}
export const removeStaff = (id: string) => deleteRow("staff", id);

/** Staff clock in / out. Returns the open or closed shift. */
export async function clock(storeId: string): Promise<Attendance> {
  if (IS_DEMO) {
    return mutate((db) => {
      const rows = coll(db, "attendance");
      const me = demoUserId() ?? "demo";
      const open = rows.find((a) => a.store_id === storeId && a.user_id === me && !a.clock_out);
      if (open) {
        open.clock_out = new Date().toISOString();
        return open;
      }
      const a: Attendance = { id: uid(), store_id: storeId, user_id: me, name: demoActor(db, storeId), clock_in: new Date().toISOString(), clock_out: null };
      rows.push(a);
      return a;
    });
  }
  const { data, error } = await supabase().rpc("clock", { p_store: storeId });
  fail(error);
  return data as Attendance;
}
export const listAttendance = (storeId: string, from?: Date, to?: Date) => listRows("attendance", storeId, { from, to });

/* ------------------------------------------------------------------ */
/* Customers, coupons, feedback                                        */
/* ------------------------------------------------------------------ */

export async function listCustomers(storeId: string) {
  const rows = await listRows("customers", storeId, { limit: 20000 });
  return num(rows, ["spent", "points", "due", "visits", "wallet"]).sort((a, b) => (b.last_visit ?? "").localeCompare(a.last_visit ?? ""));
}
export async function findCustomer(storeId: string, phone: string): Promise<Customer | null> {
  const p = normPhone(phone);
  if (p.length !== 10) return null;
  if (IS_DEMO) return coll(load(), "customers").find((c) => c.store_id === storeId && c.phone === p) ?? null;
  const { data, error } = await supabase().from("customers").select("*").eq("store_id", storeId).eq("phone", p).maybeSingle();
  if (error) return null;
  return data ? num([data as Customer], ["spent", "points", "due", "visits", "wallet"])[0] : null;
}
export async function saveCustomer(row: Partial<Customer> & { store_id: string }) {
  const phone = normPhone(row.phone);
  if (phone.length !== 10) throw new Error("Enter a 10-digit mobile number");
  return saveRow("customers", { name: "", email: "", birthday: null, gstin: "", notes: "", visits: 0, spent: 0, points: 0, due: 0, last_visit: null, ...row, phone });
}
export const deleteCustomer = (id: string) => deleteRow("customers", id);

/** Add many customers from a file (phone, name, email, birthday). Existing numbers are updated. */
export async function importCustomers(storeId: string, rows: { phone: string; name?: string; email?: string; birthday?: string | null }[]) {
  const existing = new Map((await listCustomers(storeId)).map((c) => [c.phone, c]));
  let n = 0;
  for (const r of rows) {
    const phone = normPhone(r.phone);
    if (phone.length !== 10) continue;
    const ex = existing.get(phone);
    await saveCustomer({ ...(ex ?? {}), store_id: storeId, phone, name: r.name || ex?.name || "", email: r.email || ex?.email || "", birthday: r.birthday || ex?.birthday || null });
    n++;
  }
  return n;
}

export const listCoupons = (storeId: string) => listRows("coupons", storeId).then((r) => num(r, ["value", "min_bill", "max_discount", "max_uses", "used"]));
export async function saveCoupon(row: Partial<Coupon> & { store_id: string }) {
  const code = (row.code ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new Error("Coupon code: 3 to 30 letters or numbers");
  if (IS_DEMO && load().coupons?.some((c) => c.store_id === row.store_id && c.code === code && c.id !== row.id)) throw new Error("That code already exists.");
  return saveRow("coupons", { kind: "percent", value: 10, min_bill: 0, max_discount: 0, expires_at: null, max_uses: 0, used: 0, active: true, ...row, code });
}
export const deleteCoupon = (id: string) => deleteRow("coupons", id);
export async function findCoupon(storeId: string, code: string): Promise<Coupon | null> {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (IS_DEMO) return coll(load(), "coupons").find((x) => x.store_id === storeId && x.code === c) ?? null;
  const { data } = await supabase().from("coupons").select("*").eq("store_id", storeId).ilike("code", c).maybeSingle();
  return data ? num([data as Coupon], ["value", "min_bill", "max_discount", "max_uses", "used"])[0] : null;
}

export const listFeedback = (storeId: string) => listRows("feedback", storeId, { limit: 1000 });
export const deleteFeedback = (id: string) => deleteRow("feedback", id);

/** Customer: rate the visit (public). */
export async function giveFeedback(storeId: string, f: { rating: number; comment: string; name?: string; phone?: string; orderId?: string | null }) {
  if (IS_DEMO) {
    mutate((db) => {
      const o = f.orderId ? db.orders.find((x) => x.id === f.orderId) : null;
      if (o && coll(db, "feedback").some((x) => x.store_id === storeId && x.order_number === o.number)) return;
      coll(db, "feedback").push({ id: uid(), store_id: storeId, rating: f.rating, comment: f.comment, name: f.name ?? "", phone: f.phone ?? "", order_number: o?.number ?? null, created_at: new Date().toISOString() });
    });
    return;
  }
  const { error } = await supabase().rpc("give_feedback", { p_store: storeId, p_rating: f.rating, p_comment: f.comment, p_name: f.name ?? "", p_phone: f.phone ?? "", p_order: f.orderId ?? null });
  fail(error);
}

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

export const listIngredients = (storeId: string) => listRows("ingredients", storeId, { ascending: true }).then((r) => num(r, ["stock", "low_stock", "cost"]).sort((a, b) => a.name.localeCompare(b.name)));
export const saveIngredient = (row: Partial<Ingredient> & { store_id: string }) => saveRow("ingredients", { unit: "kg", stock: 0, low_stock: 0, cost: 0, ...row });
export const deleteIngredient = (id: string) => deleteRow("ingredients", id);

export const listVendors = (storeId: string) => listRows("vendors", storeId, { ascending: true });
export const saveVendor = (row: Partial<Vendor> & { store_id: string }) => saveRow("vendors", { phone: "", gstin: "", address: "", ...row });
export const deleteVendor = (id: string) => deleteRow("vendors", id);

export const listPurchases = (storeId: string, from?: Date, to?: Date) => listRows("purchases", storeId, { from, to }).then((r) => num(r, ["total"]));

/** Record a purchase: adds the stock (and updates the latest cost). */
export async function savePurchase(row: Omit<Purchase, "id" | "created_at"> & { created_at?: string }) {
  if (IS_DEMO) {
    return mutate((db) => {
      const p: Purchase = { ...row, id: uid(), created_at: row.created_at ?? new Date().toISOString() };
      coll(db, "purchases").push(p);
      for (const l of p.lines) {
        if (!l.ref_id || !l.qty) continue;
        demoStockMove(db, { store_id: p.store_id, item_id: l.kind === "item" ? l.ref_id : null, ingredient_id: l.kind === "ingredient" ? l.ref_id : null, qty: l.qty, reason: "purchase", ref: `Purchase ${p.bill_no}` });
        if (l.cost > 0) {
          if (l.kind === "ingredient") { const g = coll(db, "ingredients").find((x) => x.id === l.ref_id); if (g) g.cost = l.cost; }
          else { const it = db.items.find((x) => x.id === l.ref_id); if (it) it.cost = l.cost; }
        }
      }
      return p;
    });
  }
  const { data, error } = await supabase().from("purchases").insert(row).select().single();
  fail(error);
  return data as Purchase;
}
/** Deleting a purchase takes its stock back out. */
export async function deletePurchase(p: Purchase) {
  if (IS_DEMO) {
    mutate((db) => {
      const rows = coll(db, "purchases");
      const i = rows.findIndex((x) => x.id === p.id);
      if (i < 0) return;
      rows.splice(i, 1);
      for (const l of p.lines) if (l.ref_id && l.qty) demoStockMove(db, { store_id: p.store_id, item_id: l.kind === "item" ? l.ref_id : null, ingredient_id: l.kind === "ingredient" ? l.ref_id : null, qty: -l.qty, reason: "purchase deleted", ref: `Purchase ${p.bill_no}` });
    });
    return;
  }
  await deleteRow("purchases", p.id);
}

/** Manual stock change: count correction, wastage, opening stock… (qty can be negative). */
export async function adjustStock(storeId: string, m: { item_id?: string | null; ingredient_id?: string | null; qty: number; reason: string }) {
  if (!m.qty) return;
  const row = { store_id: storeId, item_id: m.item_id ?? null, ingredient_id: m.ingredient_id ?? null, qty: m.qty, reason: m.reason.slice(0, 60), ref: "" };
  if (IS_DEMO) {
    mutate((db) => demoStockMove(db, row));
    return;
  }
  const { error } = await supabase().from("stock_moves").insert(row);
  fail(error);
}
export const listStockMoves = (storeId: string, from?: Date, to?: Date) => listRows("stock_moves", storeId, { from, to, limit: 3000 }).then((r) => num(r, ["qty"]));

/** Copy all categories and items from one outlet to another (same owner). */
export async function copyMenu(fromStore: string, toStore: string, onProgress?: (n: number) => void) {
  const [cats, items] = await Promise.all([listCategories(fromStore), listItems(fromStore)]);
  const have = await listCategories(toStore);
  const map = new Map<string, string>();
  for (const c of cats) {
    const ex = have.find((h) => h.name.trim().toLowerCase() === c.name.trim().toLowerCase());
    map.set(c.id, ex ? ex.id : (await saveCategory({ store_id: toStore, name: c.name, sort: c.sort })).id);
  }
  let n = 0;
  for (const it of items) {
    const { id: _id, store_id: _s, recipe: _r, ...rest } = it;
    void _id; void _s; void _r;
    await saveItem({ ...rest, store_id: toStore, category_id: it.category_id ? map.get(it.category_id) ?? null : null, stock: 0 });
    onProgress?.(++n);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* Reservations, waiter calls, token screen                            */
/* ------------------------------------------------------------------ */

export const listReservations = (storeId: string, from?: Date, to?: Date) => listRows("reservations", storeId, { from, to, ascending: true });
export const saveReservation = (row: Partial<Reservation> & { store_id: string }) => saveRow("reservations", { name: "", phone: "", party: 2, note: "", status: "confirmed", table_label: "", source: "phone", ...row } as Partial<Reservation> & { store_id: string });
export const deleteReservation = (id: string) => deleteRow("reservations", id);

/** Customer: book a table from the website. */
export async function bookTable(storeId: string, r: { name: string; phone: string; party: number; at: string; note: string; service?: string; staff?: string; duration?: number }) {
  if (IS_DEMO) {
    mutate((db) => {
      coll(db, "reservations").push({ id: uid(), store_id: storeId, name: r.name, phone: normPhone(r.phone), party: r.party, at: r.at, note: r.note, status: "requested", table_label: "", source: "website", service: r.service ?? "", staff_name: r.staff ?? "", duration: r.duration ?? 0, created_at: new Date().toISOString() });
    });
    return;
  }
  const { error } = r.service
    ? await supabase().rpc("book_table_v2", { p_store: storeId, p_name: r.name, p_phone: r.phone, p_party: r.party, p_at: r.at, p_note: r.note, p_service: r.service, p_staff: r.staff ?? "", p_duration: r.duration ?? 0 })
    : await supabase().rpc("book_table", { p_store: storeId, p_name: r.name, p_phone: r.phone, p_party: r.party, p_at: r.at, p_note: r.note });
  fail(error);
}

export const listRequests = (storeId: string) => listRows("service_requests", storeId, { where: { done: false }, limit: 100 });
export async function requestDone(id: string) {
  if (IS_DEMO) {
    mutate((db) => {
      const r = coll(db, "service_requests").find((x) => x.id === id);
      if (r) r.done = true;
    });
    return;
  }
  const { error } = await supabase().from("service_requests").update({ done: true }).eq("id", id);
  fail(error);
}
/** Customer at a table: call the waiter, ask for water or the bill. */
export async function callWaiter(storeId: string, table: string, kind: ServiceRequest["kind"]) {
  if (IS_DEMO) {
    mutate((db) => {
      const rows = coll(db, "service_requests");
      if (rows.some((r) => r.store_id === storeId && r.table_label === table && r.kind === kind && !r.done)) return;
      rows.push({ id: uid(), store_id: storeId, table_label: table, kind, done: false, created_at: new Date().toISOString() });
    });
    return;
  }
  const { error } = await supabase().rpc("call_waiter", { p_store: storeId, p_table: table, p_kind: kind });
  fail(error);
}

/** TV screen: order numbers being prepared and ready to collect. */
export async function tokenBoard(slug: string): Promise<{ name: string; preparing: number[]; ready: number[] } | null> {
  if (IS_DEMO) {
    const db = load();
    const st = db.stores.find((s) => s.slug === slug);
    if (!st) return null;
    const since = Date.now() - 8 * 3600_000;
    const recent = db.orders.filter((o) => o.store_id === st.id && new Date(o.created_at).getTime() > since);
    const nums = (f: (s: string) => boolean) => recent.filter((o) => f(o.status)).map((o) => o.number).sort((a, b) => a - b);
    return { name: st.name, preparing: nums((s) => s === "new" || s === "preparing"), ready: nums((s) => s === "ready") };
  }
  const { data, error } = await supabase().rpc("token_board", { p_slug: slug });
  fail(error);
  return data as { name: string; preparing: number[]; ready: number[] } | null;
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

export const listAudit = (storeId: string, from?: Date, to?: Date) => listRows("audit_log", storeId, { from, to, limit: 2000 });
export async function logAction(storeId: string, action: string, detail: Record<string, unknown> = {}) {
  try {
    if (IS_DEMO) return mutate((db) => demoAudit(db, storeId, action, detail));
    await supabase().rpc("log_action", { p_store: storeId, p_action: action, p_detail: detail });
  } catch {
    /* logging never blocks the shop */
  }
}

/* ------------------------------------------------------------------ */
/* Bills: void, hide, delete, collect money owed                       */
/* ------------------------------------------------------------------ */

export async function voidInvoice(inv: Invoice, reason: string): Promise<Invoice> {
  if (!reason.trim()) throw new Error("Give a reason to void the bill.");
  if (IS_DEMO) {
    return mutate((db) => {
      const row = db.invoices.find((i) => i.id === inv.id);
      if (!row) throw new Error("Bill not found");
      if (row.status === "void") return normInvoice(row);
      row.status = "void";
      row.void_reason = reason.trim();
      row.voided_at = new Date().toISOString();
      demoInvoiceEffects(db, row, -1);
      demoAudit(db, row.store_id, "bill_void", { bill: row.number, total: row.total, reason: row.void_reason });
      return normInvoice(row);
    });
  }
  const { data, error } = await supabase().from("invoices").update({ status: "void", void_reason: reason.trim() }).eq("id", inv.id).select().single();
  fail(error);
  return normInvoice(data as Invoice);
}

const GST_KEEP = "GST bills must be kept. Void the bill instead.";

export async function hideInvoice(inv: Invoice): Promise<void> {
  if (IS_DEMO) {
    mutate((db) => {
      if (demoGstRegistered(db, inv.store_id) || inv.tax > 0) throw new Error(GST_KEEP);
      const row = db.invoices.find((i) => i.id === inv.id);
      if (row && !row.hidden) {
        row.hidden = true;
        demoAudit(db, row.store_id, "bill_hidden", { bill: row.number, total: row.total });
      }
    });
    return;
  }
  const { error } = await supabase().from("invoices").update({ hidden: true }).eq("id", inv.id);
  fail(error);
}

export async function unhideInvoice(inv: Invoice): Promise<void> {
  if (IS_DEMO) {
    mutate((db) => {
      const row = db.invoices.find((i) => i.id === inv.id);
      if (row) row.hidden = false;
    });
    return;
  }
  const { error } = await supabase().from("invoices").update({ hidden: false }).eq("id", inv.id);
  fail(error);
}

export async function deleteInvoice(inv: Invoice): Promise<void> {
  if (IS_DEMO) {
    mutate((db) => {
      if (demoGstRegistered(db, inv.store_id) || inv.tax > 0) throw new Error(GST_KEEP);
      const i = db.invoices.findIndex((x) => x.id === inv.id);
      if (i < 0) return;
      const [row] = db.invoices.splice(i, 1);
      if (row.status !== "void") demoInvoiceEffects(db, row, -1);
      demoAudit(db, row.store_id, "bill_deleted", { bill: row.number, total: row.total });
    });
    return;
  }
  const { error } = await supabase().from("invoices").delete().eq("id", inv.id);
  fail(error);
}

/** Customer pays (part of) what they owe on a credit bill. */
export async function collectDue(inv: Invoice, amount: number, mode: Payment["mode"]): Promise<Invoice> {
  const due = (inv.payments ?? []).filter((p) => p.mode === "due").reduce((s, p) => s + p.amount, 0);
  const pay = Math.round(Math.min(Math.max(0, amount), due) * 100) / 100;
  if (!(pay > 0)) throw new Error("Nothing owed on this bill");
  const rest = Math.round((due - pay) * 100) / 100;
  const payments: Payment[] = [...(inv.payments ?? []).filter((p) => p.mode !== "due"), { mode, amount: pay }, ...(rest > 0 ? [{ mode: "due" as const, amount: rest }] : [])];
  // Merge same modes
  const merged = Object.values(payments.reduce<Record<string, Payment>>((m, p) => ((m[p.mode] = { mode: p.mode, amount: Math.round(((m[p.mode]?.amount ?? 0) + p.amount) * 100) / 100 }), m), {}));
  if (IS_DEMO) {
    return mutate((db) => {
      const row = db.invoices.find((i) => i.id === inv.id);
      if (!row) throw new Error("Bill not found");
      row.payments = merged;
      row.status = rest > 0 ? "due" : "paid";
      row.payment_mode = merged.filter((p) => p.amount > 0).length > 1 ? "mixed" : merged[0].mode;
      const c = coll(db, "customers").find((x) => x.store_id === row.store_id && x.phone === normPhone(row.customer_phone));
      if (c) c.due = Math.max(0, Math.round((c.due - pay) * 100) / 100);
      demoAudit(db, row.store_id, "due_collected", { bill: row.number, amount: pay });
      return normInvoice(row);
    });
  }
  const { data, error } = await supabase().from("invoices").update({ payments: merged }).eq("id", inv.id).select().single();
  fail(error);
  return normInvoice(data as Invoice);
}

/** Bills still on credit (money owed), oldest first. */
export async function listDueBills(storeId: string): Promise<Invoice[]> {
  if (IS_DEMO) return load().invoices.filter((i) => i.store_id === storeId && i.status === "due").map(normInvoice).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const { data, error } = await supabase().from("invoices").select("*").eq("store_id", storeId).eq("status", "due").order("created_at").limit(2000);
  fail(error);
  return ((data ?? []) as Invoice[]).map(normInvoice);
}

/* ------------------------------------------------------------------ */
/* API key and webhook (owner only)                                    */
/* ------------------------------------------------------------------ */

export type Secrets = { api_key_hint: string; has_key: boolean; webhook_url: string; webhook_secret: string };

export async function getSecrets(storeId: string): Promise<Secrets> {
  if (IS_DEMO) {
    const s = load().secrets?.[storeId];
    return { api_key_hint: s?.api_key_hint ?? "", has_key: !!s?.api_key_hint, webhook_url: s?.webhook_url ?? "", webhook_secret: s?.webhook_secret ?? "" };
  }
  const { data, error } = await supabase().from("store_secrets").select("api_key_hint, api_key_hash, webhook_url, webhook_secret").eq("store_id", storeId).maybeSingle();
  fail(error);
  return { api_key_hint: data?.api_key_hint ?? "", has_key: !!data?.api_key_hash, webhook_url: data?.webhook_url ?? "", webhook_secret: data?.webhook_secret ?? "" };
}

const randomKey = (prefix: string) => prefix + Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Make a new API key (the old one stops working). Shown once. */
export async function newApiKey(storeId: string): Promise<string> {
  const key = randomKey("zs_live_");
  if (IS_DEMO) {
    mutate((db) => {
      db.secrets = { ...(db.secrets ?? {}), [storeId]: { webhook_url: "", webhook_secret: "", ...(db.secrets?.[storeId] ?? {}), api_key_hint: key.slice(-4) } };
    });
    return key;
  }
  const { error } = await supabase().rpc("set_api_key", { p_store: storeId, p_key: key });
  fail(error);
  return key;
}

export async function revokeApiKey(storeId: string) {
  if (IS_DEMO) {
    mutate((db) => {
      if (db.secrets?.[storeId]) db.secrets[storeId].api_key_hint = "";
    });
    return;
  }
  const { error } = await supabase().rpc("set_api_key", { p_store: storeId, p_key: null });
  fail(error);
}

export async function saveWebhook(storeId: string, url: string): Promise<string> {
  const clean = url.trim();
  if (clean && !/^https:\/\/\S+$/.test(clean)) throw new Error("The webhook address must start with https://");
  const secret = clean ? randomKey("whsec_") : "";
  if (IS_DEMO) {
    mutate((db) => {
      db.secrets = { ...(db.secrets ?? {}), [storeId]: { api_key_hint: db.secrets?.[storeId]?.api_key_hint ?? "", webhook_url: clean, webhook_secret: secret } };
    });
    return secret;
  }
  const { error } = await supabase().from("store_secrets").upsert({ store_id: storeId, webhook_url: clean, webhook_secret: secret, updated_at: new Date().toISOString() });
  fail(error);
  return secret;
}

/* ---------------- Table transfer / merge ---------------- */

/** Move open orders to another table (also merges two tables' bills into one). */
export async function moveOrders(ids: string[], table: string | null) {
  const label = table?.trim() || null;
  if (IS_DEMO) {
    mutate((db) => {
      db.orders.forEach((o) => {
        if (ids.includes(o.id)) o.table_label = label;
      });
    });
    return;
  }
  const { error } = await supabase().from("orders").update({ table_label: label }).in("id", ids);
  fail(error);
}

/* ------------------------------------------------------------------ */
/* Daily tasks (opening / closing checklists)                          */
/* ------------------------------------------------------------------ */

export const listTasks = (storeId: string) => listRows("tasks", storeId, { ascending: true }).then((r) => r.sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at)));
export const saveTask = (row: Partial<Task> & { store_id: string }) => saveRow("tasks", { shift: "any", active: true, sort: 0, ...row });
export const deleteTask = (id: string) => deleteRow("tasks", id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const listTaskLogs = (storeId: string, day = today()) => listRows("task_logs", storeId, { where: { day }, ascending: true });
export async function tickTask(storeId: string, taskId: string, done: boolean) {
  const day = today();
  if (IS_DEMO) {
    mutate((db) => {
      const rows = coll(db, "task_logs");
      const i = rows.findIndex((r) => r.task_id === taskId && r.day === day);
      if (done && i < 0) rows.push({ id: uid(), store_id: storeId, task_id: taskId, day, done_by: demoActor(db, storeId), created_at: new Date().toISOString() });
      if (!done && i >= 0) rows.splice(i, 1);
    });
    return;
  }
  if (done) {
    const { error } = await supabase().from("task_logs").insert({ store_id: storeId, task_id: taskId, day });
    if (error && !/duplicate/i.test(error.message)) fail(error);
  } else {
    const { error } = await supabase().from("task_logs").delete().eq("task_id", taskId).eq("day", day);
    fail(error);
  }
}

/* ------------------------------------------------------------------ */
/* The shop's own Razorpay + WhatsApp Business keys (owner only)       */
/* ------------------------------------------------------------------ */

export type ShopKeys = { rzp_key_id: string; rzp_key_secret: string; rzp_webhook_secret: string; wa_phone_id: string; wa_token: string; wa_template: string; wa_lang: string; summary_phone: string };
const NO_KEYS: ShopKeys = { rzp_key_id: "", rzp_key_secret: "", rzp_webhook_secret: "", wa_phone_id: "", wa_token: "", wa_template: "", wa_lang: "en", summary_phone: "" };
const KEY_FIELDS = Object.keys(NO_KEYS) as (keyof ShopKeys)[];

export async function getShopKeys(storeId: string): Promise<ShopKeys> {
  if (IS_DEMO) return { ...NO_KEYS, ...(load().secrets?.[storeId] ?? {}) } as ShopKeys;
  // "*" so this still works before 017 adds summary_phone.
  const { data, error } = await supabase().from("store_secrets").select("*").eq("store_id", storeId).maybeSingle();
  fail(error);
  const row = (data ?? {}) as Record<string, unknown>;
  return { ...NO_KEYS, ...Object.fromEntries(KEY_FIELDS.filter((k) => row[k] !== undefined && row[k] !== null).map((k) => [k, String(row[k])])) };
}

export async function saveShopKeys(storeId: string, keys: Partial<ShopKeys>) {
  const clean = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, String(v ?? "").trim()])) as Partial<ShopKeys>;
  if (clean.rzp_key_id && !/^rzp_(test|live)_\w+$/.test(clean.rzp_key_id)) throw new Error("The Razorpay Key ID starts with rzp_live_ or rzp_test_");
  if (IS_DEMO) {
    mutate((db) => {
      db.secrets = { ...(db.secrets ?? {}), [storeId]: { api_key_hint: "", webhook_url: "", webhook_secret: "", ...(db.secrets?.[storeId] ?? {}), ...clean } };
    });
    return;
  }
  const { error } = await supabase().from("store_secrets").upsert({ store_id: storeId, ...clean, updated_at: new Date().toISOString() });
  fail(error);
}

/** Razorpay payment link for open orders (customer pays by UPI / card; the bill is made by itself). */
export async function paymentLink(storeId: string, orderIds: string[]): Promise<{ url: string; amount: number }> {
  if (IS_DEMO) throw new Error("Online payment needs the live database (not available in demo mode).");
  const res = await fetch("/api/pay/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ store_id: storeId, order_ids: orderIds }) });
  const j = (await res.json().catch(() => ({}))) as { url?: string; amount?: number; error?: string };
  if (!res.ok || !j.url) throw new Error(j.error || "Could not make the payment link");
  return { url: j.url, amount: j.amount ?? 0 };
}

/** Send a bill on WhatsApp from the shop's own WhatsApp Business number. */
export async function sendWhatsappBill(invoiceId: string): Promise<void> {
  if (IS_DEMO) throw new Error("WhatsApp sending needs the live database (not available in demo mode).");
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  const res = await fetch("/api/whatsapp/bill", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` }, body: JSON.stringify({ invoice_id: invoiceId }) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error || "WhatsApp message not sent");
}

/* ------------------------------------------------------------------ */
/* Expenses (profit & loss)                                            */
/* ------------------------------------------------------------------ */

const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const EXPENSE_CATS = ["Rent", "Salaries", "Gas", "Electricity", "Groceries & supplies", "Repairs", "Marketing", "Transport", "Petty cash", "Other"];

/** Expenses with day in [from, to) (local dates). */
export async function listExpenses(storeId: string, from: Date, to: Date): Promise<Expense[]> {
  const a = dayOf(from), b = dayOf(to);
  if (IS_DEMO) return coll(load(), "expenses").filter((e) => e.store_id === storeId && e.day >= a && e.day < b).sort((x, y) => y.day.localeCompare(x.day) || y.created_at.localeCompare(x.created_at));
  const { data, error } = await supabase().from("expenses").select("*").eq("store_id", storeId).gte("day", a).lt("day", b).order("day", { ascending: false }).limit(5000);
  fail(error);
  return num((data ?? []) as Expense[], ["amount"]);
}
export async function saveExpense(row: Partial<Expense> & { store_id: string }) {
  if (!(Number(row.amount) > 0)) throw new Error("Enter the amount");
  return saveRow("expenses", { day: today(), category: "Other", mode: "cash", note: "", ...(IS_DEMO && !row.id ? { staff_name: demoActor(load(), row.store_id) } : {}), ...row, amount: Number(row.amount) });
}
export const deleteExpense = (id: string) => deleteRow("expenses", id);

/* ------------------------------------------------------------------ */
/* Wallet, gift cards, memberships                                     */
/* ------------------------------------------------------------------ */

type SellMode = "cash" | "upi" | "card";

function demoCustomer(db: DemoDB, storeId: string, phone: string, name: string): Customer {
  db.customers = db.customers ?? [];
  let c = db.customers.find((x) => x.store_id === storeId && x.phone === phone);
  if (!c) {
    c = { id: uid(), store_id: storeId, phone, name, email: "", birthday: null, gstin: "", notes: "", visits: 0, spent: 0, points: 0, due: 0, wallet: 0, last_visit: null, created_at: new Date().toISOString() };
    db.customers.push(c);
  }
  if (!c.name && name) c.name = name;
  return c;
}
function demoMoneyIn(db: DemoDB, row: Omit<MoneyIn, "id" | "created_at" | "staff_name">) {
  db.money_in = db.money_in ?? [];
  db.money_in.push({ ...row, id: uid(), staff_name: demoActor(db, row.store_id), created_at: new Date().toISOString() });
}

/** Add money to a customer's wallet (negative = refund, owner only). Returns the new balance. */
export async function walletTopup(storeId: string, phone: string, name: string, amount: number, mode: SellMode, note = ""): Promise<number> {
  const p = normPhone(phone);
  if (p.length !== 10) throw new Error("Enter the customer's 10-digit mobile number.");
  if (!amount) throw new Error("Enter an amount.");
  if (IS_DEMO) {
    return mutate((db) => {
      const c = demoCustomer(db, storeId, p, name.trim());
      if ((c.wallet ?? 0) + amount < 0) throw new Error(`The wallet has only ₹${c.wallet ?? 0}.`);
      c.wallet = Math.round(((c.wallet ?? 0) + amount) * 100) / 100;
      demoMoneyIn(db, { store_id: storeId, kind: amount > 0 ? "wallet_topup" : "wallet_refund", amount, mode, customer_phone: p, customer_name: c.name, ref: "", note });
      return c.wallet;
    });
  }
  const { data, error } = await supabase().rpc("wallet_topup", { p_store: storeId, p_phone: p, p_name: name.trim(), p_amount: amount, p_mode: mode, p_note: note });
  fail(error);
  return Number(data ?? 0);
}

export const listGiftCards = (storeId: string) => listRows("gift_cards", storeId, { limit: 5000 }).then((r) => num(r, ["initial", "balance"]));

/** Sell a gift card; returns its code. */
export async function issueGiftCard(storeId: string, o: { amount: number; mode: SellMode; name?: string; phone?: string; days?: number }): Promise<string> {
  if (!(o.amount > 0)) throw new Error("Enter the gift card amount.");
  if (IS_DEMO) {
    return mutate((db) => {
      db.gift_cards = db.gift_cards ?? [];
      const code = "GC" + Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
      db.gift_cards.push({ id: uid(), store_id: storeId, code, initial: o.amount, balance: o.amount, name: o.name ?? "", phone: normPhone(o.phone), expires_at: o.days ? new Date(Date.now() + o.days * 864e5).toISOString() : null, active: true, created_at: new Date().toISOString() });
      demoMoneyIn(db, { store_id: storeId, kind: "gift_card", amount: o.amount, mode: o.mode, customer_phone: normPhone(o.phone), customer_name: o.name ?? "", ref: code, note: "" });
      return code;
    });
  }
  const { data, error } = await supabase().rpc("gift_card_issue", { p_store: storeId, p_amount: o.amount, p_mode: o.mode, p_name: o.name ?? "", p_phone: o.phone ?? "", p_days: o.days ?? 365 });
  fail(error);
  return String(data);
}

/** A gift card by code (null = no such card). */
export async function findGiftCard(storeId: string, code: string): Promise<GiftCard | null> {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (IS_DEMO) return coll(load(), "gift_cards").find((g) => g.store_id === storeId && g.code.toUpperCase() === c) ?? null;
  const { data, error } = await supabase().from("gift_cards").select("*").eq("store_id", storeId).ilike("code", c).maybeSingle();
  fail(error);
  return data ? num([data as GiftCard], ["initial", "balance"])[0] : null;
}

export async function setGiftCardActive(storeId: string, id: string, active: boolean) {
  if (IS_DEMO) {
    mutate((db) => { const g = (db.gift_cards ?? []).find((x) => x.id === id); if (g) g.active = active; });
    return;
  }
  const { error } = await supabase().rpc("gift_card_set_active", { p_store: storeId, p_id: id, p_active: active });
  fail(error);
}

/** Sell or renew a membership plan (Settings → Offers). Returns the new end date. */
export async function sellMembership(storeId: string, phone: string, name: string, planId: string, mode: SellMode): Promise<string> {
  const p = normPhone(phone);
  if (p.length !== 10) throw new Error("Enter the customer's 10-digit mobile number.");
  if (IS_DEMO) {
    return mutate((db) => {
      const plan = (db.stores.find((x) => x.id === storeId)?.settings?.memberships ?? []).find((x) => x.id === planId);
      if (!plan) throw new Error("That membership plan no longer exists.");
      const c = demoCustomer(db, storeId, p, name.trim());
      const start = c.member_plan === plan.id && c.member_until && new Date(c.member_until).getTime() > Date.now() ? new Date(c.member_until).getTime() : Date.now();
      c.member_plan = plan.id;
      c.member_until = new Date(start + Math.max(1, plan.days) * 864e5).toISOString();
      demoMoneyIn(db, { store_id: storeId, kind: "membership", amount: plan.price, mode, customer_phone: p, customer_name: c.name, ref: plan.name, note: "" });
      return c.member_until;
    });
  }
  const { data, error } = await supabase().rpc("membership_sell", { p_store: storeId, p_phone: p, p_name: name.trim(), p_plan: planId, p_mode: mode });
  fail(error);
  return String(data);
}

export const listMoneyIn = (storeId: string, from?: Date, to?: Date) => listRows("money_in", storeId, { from, to }).then((r) => num(r, ["amount"]));

/* ------------------------------------------------------------------ */
/* WhatsApp campaigns (shop's own WhatsApp Business)                   */
/* ------------------------------------------------------------------ */

/** Send an approved Meta template to up to 50 customers. {{1}} = the customer's name when withName. */
export async function sendCampaign(storeId: string, o: { template: string; lang: string; withName: boolean; to: { phone: string; name: string }[] }): Promise<{ sent: number; failed: { phone: string; error: string }[] }> {
  if (IS_DEMO) throw new Error("WhatsApp sending needs the live database (not available in demo mode).");
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  const res = await fetch("/api/whatsapp/campaign", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` }, body: JSON.stringify({ store_id: storeId, ...o }) });
  const j = (await res.json().catch(() => ({}))) as { sent?: number; failed?: { phone: string; error: string }[]; error?: string };
  if (!res.ok) throw new Error(j.error || "Messages not sent");
  return { sent: j.sent ?? 0, failed: j.failed ?? [] };
}

/** Order id → aggregator order id and our order number (for payout matching). */
export async function orderRefs(storeId: string, from: Date, to: Date): Promise<Record<string, { ext: string; number: number }>> {
  if (IS_DEMO) {
    return Object.fromEntries(load().orders.filter((o) => o.store_id === storeId && o.created_at >= from.toISOString() && o.created_at < to.toISOString()).map((o) => [o.id, { ext: o.external_id ?? "", number: o.number }]));
  }
  const out: Record<string, { ext: string; number: number }> = {};
  for (let offset = 0; offset < 50000; offset += 1000) {
    const { data, error } = await supabase().from("orders").select("id, number, external_id").eq("store_id", storeId).gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).range(offset, offset + 999);
    if (error && /external_id/.test(error.message)) break;
    fail(error);
    for (const o of (data ?? []) as { id: string; number: number; external_id: string | null }[]) out[o.id] = { ext: o.external_id ?? "", number: o.number };
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
