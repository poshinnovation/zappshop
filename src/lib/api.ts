"use client";

/**
 * Single data API for the whole app.
 * - Demo mode (no Supabase keys): everything is stored in this browser (localStorage).
 * - Live mode: every call goes to Supabase (Postgres + Auth + Storage + Realtime).
 * Pages only ever import from here, so switching modes needs no page changes.
 */

import { IS_DEMO } from "./config";
import { buildSeed, defaultDesign, type DemoDB } from "./seed";
import { supabase } from "./supabase";
import type {
  BusinessType,
  Category,
  DiningTable,
  Invoice,
  Item,
  Line,
  Order,
  OrderStatus,
  PaymentMode,
  PaymentStatus,
  Profile,
  PublicStore,
  Store,
  KitchenSession,
  TrackedOrder,
} from "./types";
import { cleanLines, fileToDataUrl, slugify, totals, uid, variantsOf } from "./utils";

const DB_KEY = "zappshop-demo-db-v1";
const SESSION_KEY = "zappshop-demo-session";
const IMPERSONATE_KEY = "zappshop-impersonate";
const CHANGE_EVENT = "zappshop-change";

/* ------------------------------------------------------------------ */
/* Demo storage                                                        */
/* ------------------------------------------------------------------ */

function load(): DemoDB {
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

function save(db: DemoDB) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new Error("Browser storage is full. Use smaller images or connect Supabase.");
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function mutate<T>(fn: (db: DemoDB) => T): T {
  const db = load();
  const out = fn(db);
  save(db);
  return out;
}

function demoUserId() {
  return localStorage.getItem(SESSION_KEY);
}

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export async function getSession(): Promise<Profile | null> {
  if (IS_DEMO) {
    const id = demoUserId();
    if (!id) return null;
    return load().profiles.find((p) => p.id === id) ?? null;
  }
  const { data } = await supabase().auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase().from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  return (profile as Profile) ?? null;
}

export async function signIn(email: string, password: string): Promise<Profile> {
  email = email.trim().toLowerCase();
  if (IS_DEMO) {
    const p = load().profiles.find((x) => x.email === email);
    if (!p) throw new Error("No demo account with that email. Sign up, or use a demo button below.");
    if (p.status === "blocked") throw new Error("This account has been blocked. Contact support.");
    localStorage.setItem(SESSION_KEY, p.id);
    mutate((db) => {
      const row = db.profiles.find((x) => x.id === p.id);
      if (row) row.last_login_at = new Date().toISOString();
    });
    return p;
  }
  const { error } = await supabase().auth.signInWithPassword({ email, password });
  fail(error);
  const profile = await getSession();
  if (!profile) throw new Error("Profile not found. Did you run supabase/schema.sql?");
  if (profile.status === "blocked") {
    await supabase().auth.signOut();
    throw new Error("This account has been blocked. Contact support.");
  }
  await supabase().from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", profile.id);
  return profile;
}

export type SignUpInput = {
  fullName: string;
  email: string;
  password: string;
  storeName: string;
  businessType: BusinessType;
};

/** Returns "ready" when signed in, or "confirm-email" when Supabase sent a confirmation email. */
export async function signUp(input: SignUpInput): Promise<"ready" | "confirm-email"> {
  const email = input.email.trim().toLowerCase();
  if (IS_DEMO) {
    const db = load();
    if (db.profiles.some((p) => p.email === email)) throw new Error("An account with this email already exists.");
    const id = uid();
    mutate((d) => {
      d.profiles.push({ id, email, full_name: input.fullName, role: "owner", status: "active", created_at: new Date().toISOString(), last_login_at: new Date().toISOString() });
    });
    localStorage.setItem(SESSION_KEY, id);
    await createStore({ name: input.storeName, businessType: input.businessType });
    return "ready";
  }
  localStorage.setItem("zappshop-pending-store", JSON.stringify({ name: input.storeName, businessType: input.businessType }));
  const { data, error } = await supabase().auth.signUp({
    email,
    password: input.password,
    options: { data: { full_name: input.fullName }, emailRedirectTo: `${location.origin}/dashboard` },
  });
  fail(error);
  if (!data.session) return "confirm-email";
  await createStore({ name: input.storeName, businessType: input.businessType });
  return "ready";
}

export async function signOut() {
  localStorage.removeItem(IMPERSONATE_KEY);
  if (IS_DEMO) {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  await supabase().auth.signOut();
}

/** Email a "set a new password" link that opens /reset-password. */
export async function sendPasswordReset(email: string) {
  if (IS_DEMO) return;
  const { error } = await supabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${location.origin}/reset-password` });
  fail(error);
}

/**
 * The reset link was opened: sign in with its one-time code.
 * Returns null when ready to choose a new password, or a message saying why the link didn't work.
 */
export async function startPasswordRecovery(): Promise<string | null> {
  const q = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.slice(1));
  const bad = q.get("error_description") || hash.get("error_description");
  if (bad) return /expired|invalid/i.test(bad) ? "This reset link has expired or was already used." : bad;
  if (IS_DEMO) return null;
  const sb = supabase();
  const tokenHash = q.get("token_hash");
  if (tokenHash) {
    const { error } = await sb.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error) return "This reset link has expired or was already used.";
    return null;
  }
  const code = q.get("code");
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    // The client may already have used the code by itself: then a session exists.
    if (error && !(await sb.auth.getSession()).data.session) {
      return /verifier/i.test(error.message)
        ? "Open the reset link on the same phone or computer (and the same browser) where you asked for it, or ask for a new link here."
        : "This reset link has expired or was already used.";
    }
    return null;
  }
  // Older links put the sign-in in the address after "#": the client reads it by itself.
  for (let i = 0; i < 10; i++) {
    if ((await sb.auth.getSession()).data.session) return null;
    await new Promise((r) => setTimeout(r, 200));
  }
  return "This reset link is not valid. Ask for a new one.";
}

/** Save the new password (after opening a reset link) and return the signed-in profile. */
export async function setNewPassword(password: string): Promise<Profile | null> {
  if (IS_DEMO) return getSession();
  const { error } = await supabase().auth.updateUser({ password });
  fail(error);
  return getSession();
}

/* ------------------------------------------------------------------ */
/* Stores                                                              */
/* ------------------------------------------------------------------ */

export function getImpersonation() {
  return typeof window === "undefined" ? null : localStorage.getItem(IMPERSONATE_KEY);
}
export function setImpersonation(storeId: string | null) {
  if (storeId) localStorage.setItem(IMPERSONATE_KEY, storeId);
  else localStorage.removeItem(IMPERSONATE_KEY);
}

export async function getMyStore(): Promise<Store | null> {
  const me = await getSession();
  if (!me) return null;
  const imp = getImpersonation();
  if (IS_DEMO) {
    const db = load();
    if (imp && me.role === "super_admin") return db.stores.find((s) => s.id === imp) ?? null;
    return db.stores.find((s) => s.owner_id === me.id) ?? null;
  }
  let q = supabase().from("stores").select("*");
  q = imp && me.role === "super_admin" ? q.eq("id", imp) : q.eq("owner_id", me.id);
  const { data } = await q.limit(1).maybeSingle();
  return (data as Store) ?? null;
}

export async function createStore(input: { name: string; businessType: BusinessType }): Promise<Store> {
  const me = await getSession();
  if (!me) throw new Error("Please sign in first.");
  const base = slugify(input.name) || "my-store";
  const store: Omit<Store, "id" | "created_at"> = {
    owner_id: me.id,
    name: input.name,
    slug: base,
    business_type: input.businessType,
    phone: "",
    address: "",
    tax_rate: 5,
    upi_id: "",
    plan: "free",
    plan_expires_at: null,
    status: "active",
    design: defaultDesign(input.name),
  };
  localStorage.removeItem("zappshop-pending-store");
  if (IS_DEMO) {
    return mutate((db) => {
      let slug = base;
      let n = 2;
      while (db.stores.some((s) => s.slug === slug)) slug = `${base}-${n++}`;
      const row: Store = { ...store, slug, id: uid(), created_at: new Date().toISOString() };
      db.stores.push(row);
      return row;
    });
  }
  for (let n = 1; n < 20; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const { data, error } = await supabase().from("stores").insert({ ...store, slug }).select().single();
    if (!error) return data as Store;
    if (!error.message.includes("duplicate")) throw new Error(error.message);
  }
  throw new Error("Could not find a free store link. Try another name.");
}

export async function updateStore(id: string, patch: Partial<Store>): Promise<void> {
  if (patch.slug !== undefined) patch.slug = slugify(patch.slug);
  if (IS_DEMO) {
    mutate((db) => {
      if (patch.slug && db.stores.some((s) => s.slug === patch.slug && s.id !== id)) throw new Error("That store link is already taken.");
      const s = db.stores.find((x) => x.id === id);
      if (s) Object.assign(s, patch);
    });
    return;
  }
  const { error } = await supabase().from("stores").update(patch).eq("id", id);
  if (error?.message.includes("duplicate")) throw new Error("That store link is already taken.");
  fail(error);
}

export async function getPublicStore(slug: string): Promise<PublicStore | null> {
  if (IS_DEMO) {
    const db = load();
    const store = db.stores.find((s) => s.slug === slug);
    if (!store) return null;
    return {
      store,
      categories: db.categories.filter((c) => c.store_id === store.id).sort((a, b) => a.sort - b.sort),
      items: db.items.filter((i) => i.store_id === store.id).sort((a, b) => a.sort - b.sort),
    };
  }
  const { data: store } = await supabase().from("stores").select("*").eq("slug", slug).maybeSingle();
  if (!store) return null;
  const [cats, items] = await Promise.all([
    supabase().from("categories").select("*").eq("store_id", store.id).order("sort"),
    supabase().from("items").select("*").eq("store_id", store.id).order("sort"),
  ]);
  return { store: store as Store, categories: (cats.data ?? []) as Category[], items: (items.data ?? []) as Item[] };
}

/* ------------------------------------------------------------------ */
/* Generic per-store tables (categories, items, tables)                */
/* ------------------------------------------------------------------ */

type TableName = "categories" | "items" | "tables";
type RowOf<T extends TableName> = T extends "categories" ? Category : T extends "items" ? Item : DiningTable;

async function list<T extends TableName>(table: T, storeId: string): Promise<RowOf<T>[]> {
  if (IS_DEMO) {
    const rows = (load()[table] as RowOf<T>[]).filter((r) => r.store_id === storeId);
    return rows.sort((a, b) => ("sort" in a && "sort" in b ? (a.sort as number) - (b.sort as number) : 0));
  }
  let q = supabase().from(table).select("*").eq("store_id", storeId);
  q = table === "tables" ? q.order("label") : q.order("sort");
  const { data, error } = await q;
  fail(error);
  return (data ?? []) as RowOf<T>[];
}

async function upsert<T extends TableName>(table: T, row: Partial<RowOf<T>> & { store_id: string }): Promise<RowOf<T>> {
  const full = { ...row, id: row.id ?? uid() } as RowOf<T>;
  if (IS_DEMO) {
    return mutate((db) => {
      const rows = db[table] as RowOf<T>[];
      const i = rows.findIndex((r) => r.id === full.id);
      if (i >= 0) rows[i] = { ...rows[i], ...full };
      else rows.push(full);
      return full;
    });
  }
  const { data, error } = await supabase().from(table).upsert(full).select().single();
  fail(error);
  return data as RowOf<T>;
}

async function remove(table: TableName, id: string) {
  if (IS_DEMO) {
    mutate((db) => {
      const rows = db[table] as { id: string }[];
      const i = rows.findIndex((r) => r.id === id);
      if (i >= 0) rows.splice(i, 1);
      if (table === "categories") db.items.forEach((it) => it.category_id === id && (it.category_id = null));
    });
    return;
  }
  const { error } = await supabase().from(table).delete().eq("id", id);
  fail(error);
}

export const listCategories = (storeId: string) => list("categories", storeId);
export const saveCategory = (row: Partial<Category> & { store_id: string }) => upsert("categories", row);
export const deleteCategory = (id: string) => remove("categories", id);

export const listItems = (storeId: string) => list("items", storeId);
export async function saveItem(row: Partial<Item> & { store_id: string }): Promise<Item> {
  const sizes = variantsOf(row);
  // With sizes, the item price is the lowest size price (used for "from ₹…" and sorting).
  const clean = { ...row, variants: sizes, ...(sizes.length ? { price: Math.min(...sizes.map((v) => v.price)) } : {}) };
  try {
    return await upsert("items", clean);
  } catch (e) {
    // Database not updated yet (006_item_sizes.sql): save without sizes if there are none.
    if (!sizes.length && /variants/i.test(String((e as Error).message))) {
      const { variants: _v, ...rest } = clean;
      void _v;
      return upsert("items", rest);
    }
    throw e;
  }
}

/** One row of a menu import: category, name, price, optional description / veg / sizes. */
export type MenuImportRow = { category: string; name: string; price: number; description?: string; is_veg?: boolean | null; variants?: { name: string; price: number }[] };

/** Key used to match an import row to an existing item: same name in the same category. */
export const importKey = (category: string | null | undefined, name: string) => `${(category ?? "").trim().toLowerCase()}::${name.trim().toLowerCase()}`;

/**
 * Add many items at once. Rows matching an existing item (same name in the same
 * category) update it instead: price, sizes, veg tag and description (if given).
 * Photos and Available / Sold out are kept. Missing categories are created.
 */
export async function importMenu(storeId: string, rows: MenuImportRow[], onProgress?: (done: number) => void): Promise<{ added: number; updated: number }> {
  const cats = await listCategories(storeId);
  const existing = await listItems(storeId);
  const byName = new Map(cats.map((c) => [c.name.trim().toLowerCase(), c]));
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const current = new Map(existing.map((it) => [importKey(it.category_id ? catName.get(it.category_id) : "", it.name), it]));
  let sort = existing.length;
  let done = 0;
  let added = 0;
  let updated = 0;
  for (const r of rows) {
    let categoryId: string | null = null;
    const cn = r.category?.trim();
    if (cn) {
      let c = byName.get(cn.toLowerCase());
      if (!c) {
        c = await saveCategory({ store_id: storeId, name: cn, sort: byName.size });
        byName.set(cn.toLowerCase(), c);
      }
      categoryId = c.id;
    }
    const match = current.get(importKey(cn, r.name));
    if (match) {
      await saveItem({
        ...match, price: r.price, variants: r.variants ?? [],
        ...(r.is_veg !== null && r.is_veg !== undefined ? { is_veg: r.is_veg } : {}),
        ...(r.description?.trim() ? { description: r.description.trim() } : {}),
      });
      updated++;
    } else {
      await saveItem({
        store_id: storeId, category_id: categoryId, name: r.name.trim(), price: r.price, description: r.description ?? "",
        image_url: "", is_veg: r.is_veg ?? null, available: true, sort: sort++, variants: r.variants ?? [],
      });
      added++;
    }
    onProgress?.(++done);
  }
  return { added, updated };
}
export const deleteItem = (id: string) => remove("items", id);

/** Groups of items listed more than once (same name in the same category), oldest first. */
export function findDuplicates(items: Item[], categories: Category[]): Item[][] {
  const cn = new Map(categories.map((c) => [c.id, c.name]));
  const groups = new Map<string, Item[]>();
  for (const it of [...items].sort((x, y) => x.sort - y.sort)) {
    const k = importKey(it.category_id ? cn.get(it.category_id) : "", it.name);
    groups.set(k, [...(groups.get(k) ?? []), it]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * Merge each duplicate group into one item: keep the first-added one (its photo,
 * sold-out status and position), fill in anything it is missing (photo,
 * description, sizes) from the copies, then delete the copies.
 */
export async function mergeDuplicates(groups: Item[][], onProgress?: (done: number) => void): Promise<number> {
  let removed = 0;
  let done = 0;
  for (const g of groups) {
    const keep = g.find((it) => it.image_url) ?? g[0];
    const others = g.filter((it) => it.id !== keep.id);
    const desc = keep.description?.trim() || others.find((o) => o.description?.trim())?.description || "";
    const img = keep.image_url || others.find((o) => o.image_url)?.image_url || "";
    const sizes = (keep.variants?.length ? keep.variants : others.find((o) => o.variants?.length)?.variants) ?? [];
    await saveItem({ ...keep, description: desc, image_url: img, variants: sizes });
    for (const o of others) {
      await deleteItem(o.id);
      removed++;
    }
    onProgress?.(++done);
  }
  return removed;
}

export const listTables = (storeId: string) => list("tables", storeId);
export const saveTable = (row: Partial<DiningTable> & { store_id: string }) => upsert("tables", row);
export const deleteTable = (id: string) => remove("tables", id);

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

export async function listOrders(storeId: string): Promise<Order[]> {
  if (IS_DEMO) {
    return load()
      .orders.filter((o) => o.store_id === storeId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const { data, error } = await supabase()
    .from("orders")
    .select("*")
    .eq("store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(200);
  fail(error);
  return ((data ?? []) as Order[]).map(normOrder);
}

export async function setOrderStatus(id: string, status: OrderStatus) {
  if (IS_DEMO) {
    mutate((db) => {
      const o = db.orders.find((x) => x.id === id);
      if (o) o.status = status;
    });
    return;
  }
  const { error } = await supabase().from("orders").update({ status }).eq("id", id);
  fail(error);
}

/** Called by customers from the public QR menu. Prices are re-checked on the server in live mode. */
/** Shown (and handled by the customer page) when a finished visit tries to order again. */
export const VISIT_ENDED = "This visit has ended. Please scan the QR code on your table to order again.";

export async function placeOrder(input: {
  storeId: string;
  tableLabel: string | null;
  customerName: string;
  customerPhone: string;
  note: string;
  lines: Line[];
  /** Private id of this phone page's visit: a finished visit can't order again. */
  visit?: string;
}): Promise<{ id: string | null; number: number }> {
  if (IS_DEMO) {
    return mutate((db) => {
      const store = db.stores.find((s) => s.id === input.storeId);
      if (!store || store.status !== "active") throw new Error("This store is not taking orders right now.");
      if (input.visit) {
        const mine = db.orders.filter((o) => o.store_id === store.id && o.visit_id === input.visit);
        const finished = mine.some((o) => o.payment_status === "paid" && (o.status === "served" || !!o.bill_requested_at));
        const open = mine.some((o) => o.payment_status !== "paid" && o.status !== "cancelled");
        if (finished && !open) throw new Error(VISIT_ENDED);
      }
      const lines = input.lines.map((l) => {
        const item = db.items.find((i) => i.id === l.item_id);
        if (!item) return l;
        const sizes = variantsOf(item);
        if (!sizes.length) return { ...l, name: item.name, price: item.price, variant: undefined };
        const v = sizes.find((x) => x.name === l.variant);
        if (!v) throw new Error(`Please choose a size for ${item.name}.`);
        return { ...l, name: `${item.name} (${v.name})`, price: v.price };
      });
      const t = totals(lines, store.tax_rate);
      const number = Math.max(100, ...db.orders.filter((o) => o.store_id === store.id).map((o) => o.number)) + 1;
      const id = uid();
      db.orders.push({
        id, store_id: store.id, number, table_label: input.tableLabel, customer_name: input.customerName,
        customer_phone: input.customerPhone, note: input.note, lines, ...t, status: "new", payment_status: "unpaid", payment_mode: null, paid_at: null, created_at: new Date().toISOString(), visit_id: input.visit ?? null,
      });
      return { id, number };
    });
  }
  const args = {
    p_store_id: input.storeId,
    p_table: input.tableLabel,
    p_name: input.customerName,
    p_phone: input.customerPhone,
    p_note: input.note,
    p_lines: input.lines.map((l) => ({ item_id: l.item_id, qty: l.qty, ...(l.variant ? { variant: l.variant } : {}) })),
  };
  let v2 = await supabase().rpc("place_order_v2", input.visit ? { ...args, p_visit: input.visit } : args);
  // Database not updated yet (010): the order function doesn't take a visit id; send without it.
  if (v2.error && input.visit && /p_visit|PGRST202|schema cache|function/i.test(`${v2.error.message} ${v2.error.code ?? ""}`)) {
    v2 = await supabase().rpc("place_order_v2", args);
  }
  if (!v2.error) return v2.data as { id: string; number: number };
  if (/visit has ended/i.test(v2.error.message)) throw new Error(VISIT_ENDED);
  // Database not updated yet (002_kitchen_and_tracking.sql): fall back, without tracking.
  if (!/place_order_v2|PGRST202|schema cache/i.test(`${v2.error.message} ${v2.error.code ?? ""}`)) throw new Error(v2.error.message);
  const { data, error } = await supabase().rpc("place_order", args);
  fail(error);
  return { id: null, number: data as number };
}

/** Customer's phone: live status of the orders it placed (by their private ids). */
export async function trackOrders(ids: string[]): Promise<TrackedOrder[]> {
  if (!ids.length) return [];
  if (IS_DEMO) {
    return load()
      .orders.filter((o) => ids.includes(o.id))
      .map(({ id, number, table_label, lines, subtotal, tax, total, status, payment_status, bill_requested_at, created_at }) => ({ id, number, table_label, lines, subtotal, tax, total, status, payment_status, bill_requested_at: bill_requested_at ?? null, created_at }));
  }
  const { data, error } = await supabase().rpc("track_orders", { p_ids: ids.slice(0, 20) });
  fail(error);
  return ((data ?? []) as TrackedOrder[]).map((o) => ({ ...o, lines: cleanLines(o.lines), payment_status: o.payment_status ?? "unpaid", subtotal: Number(o.subtotal), tax: Number(o.tax), total: Number(o.total) }));
}

/** Customer (or staff): "We're done, bring the bill". */
export async function requestBill(ids: string[]) {
  if (IS_DEMO) {
    mutate((db) => {
      db.orders.forEach((o) => {
        if (ids.includes(o.id) && o.payment_status !== "paid" && o.status !== "cancelled" && !o.bill_requested_at) o.bill_requested_at = new Date().toISOString();
      });
    });
    return;
  }
  const { error } = await supabase().rpc("request_bill", { p_ids: ids.slice(0, 20) });
  // Database not updated yet (007): ignore, the bill still shows on the shop's screen.
  if (error && !/request_bill|PGRST202|schema cache/i.test(`${error.message} ${error.code ?? ""}`)) throw new Error(error.message);
}

/**
 * Stores that turned off "Keep records": delete yesterday's finished orders and
 * all older bills (India time). Safe to call often; does nothing otherwise.
 */
export async function purgeDayData(store: Store): Promise<void> {
  if (store.design.keepRecords !== false) return;
  if (IS_DEMO) {
    const cut = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
    cut.setHours(0, 0, 0, 0);
    // convert the IST midnight back to a real timestamp
    const offset = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).getTime() - Date.now();
    const cutTs = cut.getTime() - offset;
    mutate((db) => {
      db.orders = db.orders.filter((o) => o.store_id !== store.id || new Date(o.created_at).getTime() >= cutTs || (o.payment_status !== "paid" && o.status !== "cancelled" && new Date(o.created_at).getTime() >= cutTs - 86400000));
      db.invoices = db.invoices.filter((i) => i.store_id !== store.id || new Date(i.created_at).getTime() >= cutTs);
    });
    return;
  }
  await supabase().rpc("purge_day_data", { p_store: store.id }); // older databases: no-op
}

/** Customer: "I've paid by UPI". The shop still confirms it from its dashboard. */
export async function claimPaid(ids: string[]) {
  if (IS_DEMO) {
    mutate((db) => {
      db.orders.forEach((o) => {
        if (ids.includes(o.id) && o.payment_status === "unpaid" && o.status !== "cancelled") {
          o.payment_status = "claimed";
          o.payment_mode = "upi";
        }
      });
    });
    return;
  }
  const { error } = await supabase().rpc("claim_paid", { p_ids: ids.slice(0, 20) });
  fail(error);
}

/**
 * Shop: mark orders paid (usually a whole table) and create ONE bill for them.
 * Pass the kitchen session when called from the kitchen screen.
 */
export async function settleOrders(storeId: string, ids: string[], mode: PaymentMode, kitchen?: KitchenSession | null): Promise<{ number: number; total: number }> {
  if (IS_DEMO) {
    if (kitchen) kitchenCheck(kitchen);
    const db = load();
    const open = db.orders.filter((o) => o.store_id === storeId && ids.includes(o.id) && o.status !== "cancelled" && o.payment_status !== "paid");
    if (!open.length) throw new Error("Nothing to pay");
    const merged = new Map<string, Line>();
    open.flatMap((o) => cleanLines(o.lines)).forEach((l) => {
      const k = `${l.item_id}|${l.name}|${l.price}`;
      const ex = merged.get(k);
      if (ex) ex.qty += l.qty;
      else merged.set(k, { ...l });
    });
    const sub = open.reduce((s, o) => s + o.subtotal, 0);
    const tax = open.reduce((s, o) => s + o.tax, 0);
    const total = open.reduce((s, o) => s + o.total, 0);
    const label = open.find((o) => o.table_label)?.table_label;
    const name = open.find((o) => o.customer_name)?.customer_name ?? (label ? `Table ${label}` : "");
    const inv = mutate((d) => {
      const number = Math.max(1000, ...d.invoices.filter((i) => i.store_id === storeId).map((i) => i.number)) + 1;
      const row: Invoice = {
        id: uid(), store_id: storeId, number, customer_name: name, customer_phone: open.find((o) => o.customer_phone)?.customer_phone ?? "",
        lines: [...merged.values()], subtotal: sub, discount: 0, tax, total, payment_mode: mode, created_at: new Date().toISOString(),
      };
      d.invoices.push(row);
      d.orders.forEach((o) => {
        if (open.some((x) => x.id === o.id)) {
          o.payment_status = "paid";
          o.payment_mode = mode;
          o.paid_at = new Date().toISOString();
        }
      });
      return row;
    });
    return { number: inv.number, total: inv.total };
  }
  const { data, error } = await supabase().rpc("settle_orders", { p_store: storeId, p_ids: ids, p_mode: mode, p_code: kitchen?.code ?? null });
  if (error && /settle_orders|PGRST202|schema cache/i.test(error.message)) throw new Error("Database update needed: run supabase/003_payments.sql in Supabase.");
  fail(error);
  const r = data as { number: number; total: number };
  return { number: r.number, total: Number(r.total) };
}

/** Normalise rows from the database (numeric columns arrive as strings; older rows lack payment fields). */
function normOrder(o: Order): Order {
  return { ...o, lines: cleanLines(o.lines), subtotal: Number(o.subtotal), tax: Number(o.tax), total: Number(o.total), payment_status: (o.payment_status ?? "unpaid") as PaymentStatus, payment_mode: o.payment_mode ?? null, paid_at: o.paid_at ?? null, bill_requested_at: o.bill_requested_at ?? null };
}

/* ------------------------------------------------------------------ */
/* Kitchen screen (staff sign in with store link + kitchen code)       */
/* ------------------------------------------------------------------ */

const KITCHEN_KEY = "zappshop-kitchen";
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function newKitchenCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/** Owner: the current kitchen code, or null if none has been made yet. */
export async function getKitchenCode(storeId: string): Promise<string | null> {
  if (IS_DEMO) return load().kitchen?.[storeId] ?? null;
  const { data, error } = await supabase().from("kitchen_access").select("code").eq("store_id", storeId).maybeSingle();
  if (error && /kitchen_access/.test(error.message)) throw new Error("Database update needed: run supabase/002_kitchen_and_tracking.sql in Supabase.");
  fail(error);
  return (data?.code as string) ?? null;
}

/** Owner: make a new code. Every kitchen device using the old one is signed out. */
export async function resetKitchenCode(storeId: string): Promise<string> {
  const code = newKitchenCode();
  if (IS_DEMO) {
    mutate((db) => {
      db.kitchen = { ...(db.kitchen ?? {}), [storeId]: code };
    });
    return code;
  }
  const { error } = await supabase().from("kitchen_access").upsert({ store_id: storeId, code, updated_at: new Date().toISOString() });
  fail(error);
  return code;
}

export function getKitchenSession(): KitchenSession | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(KITCHEN_KEY) || "null");
  } catch {
    return null;
  }
}

export function kitchenLogout() {
  localStorage.removeItem(KITCHEN_KEY);
}

/** Accepts a store slug or any store link (chai-co, chai-co.zappshop.com, zappshop.com/s/chai-co). */
function slugFromInput(input: string) {
  let v = input.trim().toLowerCase().replace(/^https?:\/\//, "");
  if (v.includes("/s/")) v = v.split("/s/")[1];
  else if (v.includes(".")) v = v.split(".")[0];
  return slugify(v.split(/[?#/]/)[0]);
}

export async function kitchenLogin(storeInput: string, rawCode: string): Promise<KitchenSession> {
  const slug = slugFromInput(storeInput);
  const code = rawCode.replace(/[\s-]/g, "").toUpperCase();
  let session: KitchenSession;
  if (IS_DEMO) {
    const db = load();
    const store = db.stores.find((s) => s.slug === slug);
    if (!store || !code || db.kitchen?.[store.id] !== code || store.status !== "active") throw new Error("Wrong store link or kitchen code.");
    session = { storeId: store.id, name: store.name, slug: store.slug, business_type: store.business_type, code };
  } else {
    const { data, error } = await supabase().rpc("kitchen_login", { p_slug: slug, p_code: code });
    fail(error);
    const s = data as { id: string; name: string; slug: string; business_type: BusinessType };
    session = { storeId: s.id, name: s.name, slug: s.slug, business_type: s.business_type, code };
  }
  localStorage.setItem(KITCHEN_KEY, JSON.stringify(session));
  return session;
}

function kitchenCheck(k: KitchenSession) {
  const db = load();
  const store = db.stores.find((s) => s.id === k.storeId);
  if (!store || db.kitchen?.[k.storeId] !== k.code || store.status !== "active") throw new Error("Kitchen code changed. Please log in again.");
  return { db, store };
}

export async function kitchenOrders(k: KitchenSession): Promise<Order[]> {
  if (IS_DEMO) {
    const since = Date.now() - 12 * 3600_000;
    return kitchenCheck(k)
      .db.orders.filter((o) => o.store_id === k.storeId && (["new", "preparing", "ready"].includes(o.status) || (o.status === "served" && (o.payment_status !== "paid" || new Date(o.created_at).getTime() > since))))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const { data, error } = await supabase().rpc("kitchen_orders", { p_store: k.storeId, p_code: k.code });
  fail(error);
  return ((data ?? []) as Order[]).map(normOrder);
}

/** Push alerts: save this owner device for the store (does nothing in demo mode). */
export async function savePushSub(storeId: string, s: { endpoint: string; p256dh: string; auth: string }) {
  if (IS_DEMO) return;
  const { error } = await supabase().rpc("push_subscribe", { p_store: storeId, p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth });
  if (error && !/push_subscribe|PGRST202|schema cache/i.test(error.message)) throw new Error(error.message);
}

/** Push alerts: save this kitchen device (checked with the kitchen code). */
export async function saveKitchenPushSub(k: KitchenSession, s: { endpoint: string; p256dh: string; auth: string }) {
  if (IS_DEMO) return;
  const { error } = await supabase().rpc("kitchen_push_subscribe", { p_store: k.storeId, p_code: k.code, p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth });
  if (error && !/kitchen_push_subscribe|PGRST202|schema cache/i.test(error.message)) throw new Error(error.message);
}

export async function kitchenSetStatus(k: KitchenSession, order: Order, status: OrderStatus) {
  if (IS_DEMO) {
    kitchenCheck(k);
    await setOrderStatus(order.id, status);
    return;
  }
  const { error } = await supabase().rpc("kitchen_set_status", { p_store: k.storeId, p_code: k.code, p_order: order.id, p_status: status });
  fail(error);
}

/** Calls `cb` whenever orders (or anything, in demo mode) change. Returns an unsubscribe function. */
export function subscribe(storeId: string, cb: () => void): () => void {
  if (IS_DEMO) {
    const onStorage = (e: StorageEvent) => e.key === DB_KEY && cb();
    window.addEventListener(CHANGE_EVENT, cb);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  const channel = supabase()
    .channel(`orders-${storeId}-${uid()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `store_id=eq.${storeId}` }, cb)
    .subscribe();
  return () => {
    supabase().removeChannel(channel);
  };
}

/* ------------------------------------------------------------------ */
/* Invoices (Quick Bill)                                               */
/* ------------------------------------------------------------------ */

export async function listInvoices(storeId: string): Promise<Invoice[]> {
  if (IS_DEMO) {
    return load()
      .invoices.filter((i) => i.store_id === storeId)
      .map((i) => ({ ...i, lines: cleanLines(i.lines) }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const { data, error } = await supabase()
    .from("invoices")
    .select("*")
    .eq("store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(500);
  fail(error);
  return ((data ?? []) as Invoice[]).map((i) => ({ ...i, lines: cleanLines(i.lines), subtotal: Number(i.subtotal), discount: Number(i.discount), tax: Number(i.tax), total: Number(i.total) }));
}

export async function createInvoice(input: {
  storeId: string;
  taxRate: number;
  customerName: string;
  customerPhone: string;
  lines: Line[];
  discount: number;
  paymentMode: PaymentMode;
}): Promise<Invoice> {
  const t = totals(input.lines, input.taxRate, input.discount);
  const row = {
    store_id: input.storeId,
    customer_name: input.customerName,
    customer_phone: input.customerPhone,
    lines: input.lines,
    discount: input.discount,
    payment_mode: input.paymentMode,
    ...t,
  };
  if (IS_DEMO) {
    return mutate((db) => {
      const number = Math.max(1000, ...db.invoices.filter((i) => i.store_id === input.storeId).map((i) => i.number)) + 1;
      const inv: Invoice = { ...row, id: uid(), number, created_at: new Date().toISOString() };
      db.invoices.push(inv);
      return inv;
    });
  }
  const { data, error } = await supabase().from("invoices").insert(row).select().single();
  fail(error);
  return data as Invoice;
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

export async function uploadImage(storeId: string, file: File): Promise<string> {
  const dataUrl = await fileToDataUrl(file, IS_DEMO ? 640 : 1200);
  if (IS_DEMO) return dataUrl;
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${storeId}/${uid()}.jpg`;
  const { error } = await supabase().storage.from("media").upload(path, blob, { contentType: "image/jpeg" });
  fail(error);
  return supabase().storage.from("media").getPublicUrl(path).data.publicUrl;
}

/* ------------------------------------------------------------------ */
/* Super admin                                                         */
/* ------------------------------------------------------------------ */

export async function adminListStores(): Promise<Store[]> {
  if (IS_DEMO) return [...load().stores].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { data, error } = await supabase().from("stores").select("*").order("created_at", { ascending: false });
  fail(error);
  return (data ?? []) as Store[];
}

/** Which salesperson's promo code each shop used (empty before supabase/014 is run). */
export async function adminListReferrals(): Promise<{ store_id: string; code: string; salesperson: string }[]> {
  if (IS_DEMO) return [];
  const { data, error } = await supabase().from("promo_redemptions").select("store_id, code, salesperson");
  if (error) return [];
  return (data ?? []).filter((r) => r.store_id) as { store_id: string; code: string; salesperson: string }[];
}

export async function adminListProfiles(): Promise<Profile[]> {
  if (IS_DEMO) return [...load().profiles].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { data, error } = await supabase().from("profiles").select("*").order("created_at", { ascending: false });
  fail(error);
  return (data ?? []) as Profile[];
}

export async function adminSetUserStatus(id: string, status: Profile["status"]) {
  if (IS_DEMO) {
    mutate((db) => {
      const p = db.profiles.find((x) => x.id === id);
      if (p) p.status = status;
    });
    return;
  }
  const { error } = await supabase().from("profiles").update({ status }).eq("id", id);
  fail(error);
}

export async function adminPlatformCounts(): Promise<{ orders: number; invoices: number; revenue: number }> {
  if (IS_DEMO) {
    const db = load();
    return {
      orders: db.orders.length,
      invoices: db.invoices.length,
      revenue: db.invoices.reduce((s, i) => s + i.total, 0),
    };
  }
  const [o, i] = await Promise.all([
    supabase().from("orders").select("id", { count: "exact", head: true }),
    supabase().from("invoices").select("total").limit(5000),
  ]);
  return {
    orders: o.count ?? 0,
    invoices: i.data?.length ?? 0,
    revenue: (i.data ?? []).reduce((s, r) => s + Number(r.total), 0),
  };
}

/** Demo only: wipe the browser database back to the sample data. */
export function resetDemo() {
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(IMPERSONATE_KEY);
  load();
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function demoLoginAs(email: string) {
  return signIn(email, "demo");
}
