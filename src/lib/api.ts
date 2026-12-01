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
  Profile,
  PublicStore,
  Store,
} from "./types";
import { fileToDataUrl, slugify, totals, uid } from "./utils";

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

export async function sendPasswordReset(email: string) {
  if (IS_DEMO) return;
  const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/login` });
  fail(error);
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
export const saveItem = (row: Partial<Item> & { store_id: string }) => upsert("items", row);
export const deleteItem = (id: string) => remove("items", id);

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
  return (data ?? []) as Order[];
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
export async function placeOrder(input: {
  storeId: string;
  tableLabel: string | null;
  customerName: string;
  customerPhone: string;
  note: string;
  lines: Line[];
}): Promise<number> {
  if (IS_DEMO) {
    return mutate((db) => {
      const store = db.stores.find((s) => s.id === input.storeId);
      if (!store || store.status !== "active") throw new Error("This store is not taking orders right now.");
      const lines = input.lines.map((l) => {
        const item = db.items.find((i) => i.id === l.item_id);
        return { ...l, name: item?.name ?? l.name, price: item?.price ?? l.price };
      });
      const t = totals(lines, store.tax_rate);
      const number = Math.max(100, ...db.orders.filter((o) => o.store_id === store.id).map((o) => o.number)) + 1;
      db.orders.push({
        id: uid(), store_id: store.id, number, table_label: input.tableLabel, customer_name: input.customerName,
        customer_phone: input.customerPhone, note: input.note, lines, ...t, status: "new", created_at: new Date().toISOString(),
      });
      return number;
    });
  }
  const { data, error } = await supabase().rpc("place_order", {
    p_store_id: input.storeId,
    p_table: input.tableLabel,
    p_name: input.customerName,
    p_phone: input.customerPhone,
    p_note: input.note,
    p_lines: input.lines.map((l) => ({ item_id: l.item_id, qty: l.qty })),
  });
  fail(error);
  return data as number;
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
    .channel(`orders-${storeId}`)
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
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const { data, error } = await supabase()
    .from("invoices")
    .select("*")
    .eq("store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(500);
  fail(error);
  return (data ?? []) as Invoice[];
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
