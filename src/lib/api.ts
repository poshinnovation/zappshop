"use client";

/**
 * Single data API for the whole app.
 * - Demo mode (no Supabase keys): everything is stored in this browser (localStorage).
 * - Live mode: every call goes to Supabase (Postgres + Auth + Storage + Realtime).
 * Pages only ever import from here, so switching modes needs no page changes.
 */

import { IS_DEMO } from "./config";
import { catOpen, priceNow } from "./pricing";
import { defaultDesign } from "./seed";
import { supabase } from "./supabase";
import type {
  Access,
  BusinessType,
  ChosenAddon,
  OrderType,
  PayMethod,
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
import { cleanLines, fileToDataUrl, slugify, uid, variantsOf } from "./utils";

import { CHANGE_EVENT, DB_KEY, demoActor, demoAudit, demoCheckPrepaid, demoInvoiceEffects, demoUserId, IMPERSONATE_KEY, load, mutate, normPhone, SESSION_KEY } from "./demo-db";
import { computeBill, isLoose, settingsOf } from "./gst";
import { OWNER_ACCESS } from "./perms";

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
  const PROFILE_CACHE = "zappshop-profile-cache";
  const offline = (e: unknown) => (typeof navigator !== "undefined" && !navigator.onLine) || /fetch|network|load failed/i.test(String((e as Error)?.message ?? e));
  const saved = async () => {
    // No internet: trust the session saved on this device and the last profile we saw.
    const s = (await supabase().auth.getSession()).data.session;
    if (!s) return null;
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE_CACHE) || "null") as Profile | null;
      return p && p.id === s.user.id ? p : null;
    } catch {
      return null;
    }
  };
  let res;
  try {
    res = await supabase().auth.getUser();
  } catch (e) {
    if (offline(e)) return saved();
    throw e;
  }
  if (!res.data.user) return res.error && offline(res.error) ? saved() : null;
  const { data: profile, error } = await supabase().from("profiles").select("*").eq("id", res.data.user.id).maybeSingle();
  if (error && offline(error)) return saved();
  if (profile) {
    try { localStorage.setItem(PROFILE_CACHE, JSON.stringify(profile)); } catch { /* storage full */ }
  }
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

/** Message shown when the database is missing the latest update. */
export const DB_UPDATE = "Database update needed: run supabase/015_pos_suite.sql in Supabase (SQL Editor → New query → paste → Run).";
const needsUpdate = (e: { message: string; code?: string } | null, fn: string) => !!e && new RegExp(`${fn}|PGRST202|schema cache|does not exist`, "i").test(`${e.message} ${e.code ?? ""}`);

const CURRENT_KEY = "zappshop-current-store";
export type Membership = { store: Store; access: Access };

/** Choose which outlet the dashboard shows (owners with several stores, or staff of several shops). */
export function setCurrentStore(id: string) {
  localStorage.setItem(CURRENT_KEY, id);
}

/** Every store this person can open: their own (as owner) and where they are staff. */
export async function myMemberships(): Promise<Membership[]> {
  const me = await getSession();
  if (!me) return [];
  const imp = getImpersonation();
  const owner = (store: Store): Membership => ({ store, access: { ...OWNER_ACCESS, name: me.full_name } });
  if (IS_DEMO) {
    const db = load();
    if (imp && me.role === "super_admin") {
      const st = db.stores.find((s) => s.id === imp);
      return st ? [owner(st)] : [];
    }
    const own = db.stores.filter((s) => s.owner_id === me.id).map(owner);
    const staff = (db.staff ?? [])
      .filter((t) => t.active && t.email.toLowerCase() === me.email.toLowerCase())
      .flatMap((t) => {
        const st = db.stores.find((x) => x.id === t.store_id);
        return st && !own.some((o) => o.store.id === st.id) ? [{ store: st, access: { role: t.role, perms: t.perms, name: t.name } }] : [];
      });
    return [...own, ...staff];
  }
  if (imp && me.role === "super_admin") {
    const { data } = await supabase().from("stores").select("*").eq("id", imp).maybeSingle();
    return data ? [owner(data as Store)] : [];
  }
  const [own, mem] = await Promise.all([
    supabase().from("stores").select("*").eq("owner_id", me.id).order("created_at"),
    supabase().rpc("my_memberships"),
  ]);
  // No internet: throw, so the dashboard uses the copy saved on this device instead of "no store".
  if (own.error) throw new Error(own.error.message || "Failed to fetch");
  const out = ((own.data ?? []) as Store[]).map(owner);
  if (!mem.error) {
    for (const m of (mem.data ?? []) as { store: Store; role: Access["role"]; perms: Access["perms"]; name: string }[]) {
      if (!out.some((o) => o.store.id === m.store.id)) out.push({ store: m.store, access: { role: m.role, perms: m.perms ?? [], name: m.name } });
    }
  }
  return out;
}

/** The store the dashboard is showing, with what this person may do there. */
export async function getMyAccess(): Promise<Membership | null> {
  const list = await myMemberships();
  if (!list.length) return null;
  const cur = typeof window === "undefined" ? null : localStorage.getItem(CURRENT_KEY);
  return list.find((m) => m.store.id === cur) ?? list[0];
}

export async function getMyStore(): Promise<Store | null> {
  return (await getMyAccess())?.store ?? null;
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
    settings: {},
  };
  localStorage.removeItem("zappshop-pending-store");
  if (IS_DEMO) {
    return mutate((db) => {
      let slug = base;
      let n = 2;
      while (db.stores.some((s) => s.slug === slug)) slug = `${base}-${n++}`;
      const row: Store = { ...store, slug, id: uid(), created_at: new Date().toISOString() };
      db.stores.push(row);
      localStorage.setItem(CURRENT_KEY, row.id);
      return row;
    });
  }
  for (let n = 1; n < 20; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    let { data, error } = await supabase().from("stores").insert({ ...store, slug }).select().single();
    // Database not updated yet (015): no settings column.
    if (error && /settings/i.test(error.message)) {
      const { settings: _s, ...rest } = store;
      void _s;
      ({ data, error } = await supabase().from("stores").insert({ ...rest, slug }).select().single());
    }
    if (!error) {
      localStorage.setItem(CURRENT_KEY, (data as Store).id);
      return data as Store;
    }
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
    const msg = String((e as Error).message);
    if (/tax_rate|hsn|barcode|track_stock|addons|recipe|station|combo|column/i.test(msg) && !/variants/i.test(msg)) throw new Error(DB_UPDATE);
    // Database not updated yet (006_item_sizes.sql): save without sizes if there are none.
    if (!sizes.length && /variants/i.test(msg)) {
      const { variants: _v, ...rest } = clean;
      void _v;
      return upsert("items", rest);
    }
    throw e;
  }
}

/** One row of a menu import: category, name, price, optional description / veg / sizes. */
export type MenuImportRow = {
  category: string; name: string; price: number; description?: string; is_veg?: boolean | null; variants?: { name: string; price: number }[];
} & Partial<Pick<Item, "tax_rate" | "hsn" | "code" | "barcode" | "unit" | "mrp" | "cost" | "track_stock" | "stock" | "station">>;

/** The optional columns of an import row that should be saved on the item. */
const importExtras = (r: MenuImportRow) => {
  const keys = ["tax_rate", "hsn", "code", "barcode", "unit", "mrp", "cost", "track_stock", "station"] as const;
  return Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])) as Partial<Item>;
};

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
        ...importExtras(r),
      });
      updated++;
    } else {
      await saveItem({
        store_id: storeId, category_id: categoryId, name: r.name.trim(), price: r.price, description: r.description ?? "",
        image_url: "", is_veg: r.is_veg ?? null, available: true, sort: sort++, variants: r.variants ?? [],
        ...importExtras(r), ...(r.stock !== undefined ? { stock: r.stock } : {}),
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
  orderType?: OrderType;
  address?: string;
  /** Staff only: where the order came from (Swiggy, Zomato, phone…). */
  source?: string;
}): Promise<{ id: string | null; number: number }> {
  const type = input.orderType ?? "dine_in";
  if (IS_DEMO) {
    return mutate((db) => {
      const store = db.stores.find((s) => s.id === input.storeId);
      if (!store || store.status !== "active") throw new Error("This store is not taking orders right now.");
      if (type === "delivery" && !input.address?.trim()) throw new Error("Please add your delivery address.");
      if (input.visit) {
        const mine = db.orders.filter((o) => o.store_id === store.id && o.visit_id === input.visit);
        const finished = mine.some((o) => o.payment_status === "paid" && (o.status === "served" || !!o.bill_requested_at));
        const open = mine.some((o) => o.payment_status !== "paid" && o.status !== "cancelled");
        if (finished && !open) throw new Error(VISIT_ENDED);
      }
      const me = db.profiles.find((p) => p.id === demoUserId());
      const lines = input.lines.map((l) => {
        const item = db.items.find((i) => i.id === l.item_id);
        if (!item) return l;
        if (!item.available) throw new Error("An item in your cart is no longer available.");
        const sizes = variantsOf(item);
        let price = item.price;
        let name = item.name;
        let variant: string | undefined;
        if (sizes.length) {
          const v = sizes.find((x) => x.name === l.variant);
          if (!v) throw new Error(`Please choose a size for ${item.name}.`);
          price = v.price;
          name = `${item.name} (${v.name})`;
          variant = v.name;
        }
        if (!me && !catOpen(settingsOf(store), item.category_id)) throw new Error(`${item.name} is not being served right now.`);
        price = priceNow(settingsOf(store), item, price);
        const chosen: ChosenAddon[] = [];
        for (const a of l.addons ?? []) {
          const g = (item.addons ?? []).find((x) => x.name === a.group);
          const o = g?.options.find((x) => x.name === a.name);
          if (!g || !o) throw new Error(`An option for ${item.name} is no longer available.`);
          chosen.push({ group: g.name, name: o.name, price: o.price });
        }
        for (const g of item.addons ?? []) {
          const n = chosen.filter((c) => c.group === g.name).length;
          if (n < (g.min || 0)) throw new Error(`Please choose ${g.name} for ${item.name}.`);
          if (g.max > 0 && n > g.max) throw new Error(`Too many choices in ${g.name} for ${item.name}.`);
        }
        const qty = isLoose(item.unit) ? Math.round(Math.min(100, Math.max(0.01, l.qty)) * 1000) / 1000 : Math.max(1, Math.min(50, Math.floor(l.qty)));
        if (item.track_stock && Number(item.stock ?? 0) < qty) throw new Error(`Only ${Math.max(0, Number(item.stock ?? 0))} left of ${item.name}.`);
        const out: Line = { item_id: item.id, name, price: price + chosen.reduce((s, c) => s + c.price, 0), qty, tax_rate: item.tax_rate ?? store.tax_rate };
        if (variant) out.variant = variant;
        if (chosen.length) out.addons = chosen;
        if (item.hsn) out.hsn = item.hsn;
        if (item.unit && item.unit !== "pcs") out.unit = item.unit;
        if (item.station) out.station = item.station;
        if (item.combo?.length) out.combo = item.combo.map((c) => ({ name: c.name, qty: Number(c.qty) || 1 }));
        if (l.note?.trim()) out.note = l.note.trim().slice(0, 100);
        return out;
      });
      const b = computeBill({ lines, taxRate: store.tax_rate, inclusive: !!settingsOf(store).taxInclusive });
      const number = Math.max(100, ...db.orders.filter((o) => o.store_id === store.id).map((o) => o.number)) + 1;
      const id = uid();
      db.orders.push({
        id, store_id: store.id, number, table_label: input.tableLabel, customer_name: input.customerName,
        customer_phone: input.customerPhone, note: input.note, lines, subtotal: b.subtotal, tax: b.tax, total: b.total, status: "new", payment_status: "unpaid", payment_mode: null, paid_at: null, created_at: new Date().toISOString(), visit_id: input.visit ?? null,
        order_type: type, address: input.address ?? "", source: me ? input.source ?? "" : "", staff_name: me ? demoActor(db, store.id) : "",
      });
      return { id, number };
    });
  }
  const lineArgs = input.lines.map((l) => ({
    item_id: l.item_id, qty: l.qty,
    ...(l.variant ? { variant: l.variant } : {}),
    ...(l.addons?.length ? { addons: l.addons.map((a) => ({ group: a.group, name: a.name })) } : {}),
    ...(l.note?.trim() ? { note: l.note.trim() } : {}),
  }));
  const v3 = await supabase().rpc("place_order_v3", {
    p_store_id: input.storeId, p_table: input.tableLabel, p_name: input.customerName, p_phone: input.customerPhone, p_note: input.note,
    p_lines: lineArgs, p_visit: input.visit ?? null, p_type: type, p_address: input.address ?? "", p_source: input.source ?? "",
  });
  if (!v3.error) return v3.data as { id: string; number: number };
  if (/visit has ended/i.test(v3.error.message)) throw new Error(VISIT_ENDED);
  if (!needsUpdate(v3.error, "place_order_v3")) throw new Error(v3.error.message);
  // Database not updated yet (015): older order function (no add-ons / delivery).
  if (input.lines.some((l) => l.addons?.length) || type === "delivery") throw new Error("This store's menu is being updated. Please order from the staff for now.");
  const args = {
    p_store_id: input.storeId,
    p_table: input.tableLabel,
    p_name: input.customerName,
    p_phone: input.customerPhone,
    p_note: input.note,
    p_lines: input.lines.map((l) => ({ item_id: l.item_id, qty: l.qty, ...(l.variant ? { variant: l.variant } : {}) })),
  };
  let v2 = await supabase().rpc("place_order_v2", input.visit ? { ...args, p_visit: input.visit } : args);
  if (v2.error && input.visit && /p_visit|PGRST202|schema cache|function/i.test(`${v2.error.message} ${v2.error.code ?? ""}`)) {
    v2 = await supabase().rpc("place_order_v2", args);
  }
  if (!v2.error) return v2.data as { id: string; number: number };
  if (/visit has ended/i.test(v2.error.message)) throw new Error(VISIT_ENDED);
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
  if (store.design.keepRecords !== false || settingsOf(store).gstin?.trim()) return;
  if (IS_DEMO) {
    const cut = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
    cut.setHours(0, 0, 0, 0);
    // convert the IST midnight back to a real timestamp
    const offset = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).getTime() - Date.now();
    const cutTs = cut.getTime() - offset;
    mutate((db) => {
      db.orders = db.orders.filter((o) => o.store_id !== store.id || new Date(o.created_at).getTime() >= cutTs || (o.payment_status !== "paid" && o.status !== "cancelled" && new Date(o.created_at).getTime() >= cutTs - 86400000));
      db.invoices = db.invoices.filter((i) => i.store_id !== store.id || new Date(i.created_at).getTime() >= cutTs || i.tax > 0 || i.status === "due");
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
      const { qty: _q, ...rest } = l;
      void _q;
      const k = JSON.stringify(rest);
      const ex = merged.get(k);
      if (ex) ex.qty += l.qty;
      else merged.set(k, { ...l });
    });
    const store = db.stores.find((s) => s.id === storeId)!;
    const b = computeBill({ lines: [...merged.values()], taxRate: store.tax_rate, inclusive: !!settingsOf(store).taxInclusive, interState: !!settingsOf(store).interState });
    const label = open.find((o) => o.table_label)?.table_label ?? null;
    const name = open.find((o) => o.customer_name)?.customer_name ?? (label ? `Table ${label}` : "");
    const inv = mutate((d) => {
      const number = Math.max(1000, ...d.invoices.filter((i) => i.store_id === storeId).map((i) => i.number)) + 1;
      const row: Invoice = {
        id: uid(), store_id: storeId, number, customer_name: name, customer_phone: open.find((o) => o.customer_phone)?.customer_phone ?? "",
        lines: [...merged.values()], subtotal: b.subtotal, discount: 0, tax: b.tax, total: b.total, payment_mode: mode, created_at: new Date().toISOString(),
        cgst: b.cgst, sgst: b.sgst, igst: b.igst, tax_breakup: b.tax_breakup, tax_inclusive: !!settingsOf(store).taxInclusive, payments: [{ mode: mode as PayMethod, amount: b.total }],
        status: "paid", order_type: open[0].order_type ?? "dine_in", table_label: label, order_ids: open.map((o) => o.id), staff_name: demoActor(d, storeId), points_earned: 0,
      };
      d.invoices.push(row);
      demoInvoiceEffects(d, row, 1);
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
    .on("postgres_changes", { event: "*", schema: "public", table: "service_requests", filter: `store_id=eq.${storeId}` }, cb)
    .on("postgres_changes", { event: "*", schema: "public", table: "invoices", filter: `store_id=eq.${storeId}` }, cb)
    .on("postgres_changes", { event: "*", schema: "public", table: "reservations", filter: `store_id=eq.${storeId}` }, cb)
    .subscribe();
  return () => {
    supabase().removeChannel(channel);
  };
}

/* ------------------------------------------------------------------ */
/* Invoices (Quick Bill)                                               */
/* ------------------------------------------------------------------ */

/** Numbers arrive as strings from the database; older bills lack the newer fields. */
export function normInvoice(i: Invoice): Invoice {
  const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
  return {
    ...i,
    lines: cleanLines(i.lines),
    subtotal: n(i.subtotal), discount: n(i.discount), tax: n(i.tax), total: n(i.total),
    service_charge: n(i.service_charge), packaging: n(i.packaging), delivery_charge: n(i.delivery_charge), round_off: n(i.round_off),
    cgst: n(i.cgst), sgst: n(i.sgst), igst: n(i.igst), commission: n(i.commission), points_earned: n(i.points_earned), points_redeemed: n(i.points_redeemed),
    tax_breakup: (i.tax_breakup ?? []).map((t) => ({ rate: n(t.rate), taxable: n(t.taxable), tax: n(t.tax) })),
    payments: (i.payments?.length ? i.payments : [{ mode: (["cash", "upi", "card", "due", "online"].includes(i.payment_mode) ? i.payment_mode : "cash") as PayMethod, amount: n(i.total) }]).map((p) => ({ mode: p.mode, amount: n(p.amount), ...(p.ref ? { ref: p.ref } : {}) })),
    status: i.status ?? "paid",
    hidden: !!i.hidden,
  };
}

/**
 * Bills of a store, newest first. With from / to: every bill in that time
 * (for reports and exports); without: the latest 500.
 */
export async function listInvoices(storeId: string, opts: { from?: Date; to?: Date; includeHidden?: boolean } = {}): Promise<Invoice[]> {
  const inRange = (iso: string) => (!opts.from || new Date(iso) >= opts.from) && (!opts.to || new Date(iso) < opts.to);
  if (IS_DEMO) {
    return load()
      .invoices.filter((i) => i.store_id === storeId && inRange(i.created_at) && (opts.includeHidden || !i.hidden))
      .map(normInvoice)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const out: Invoice[] = [];
  const page = 1000;
  const max = opts.from ? 50000 : 500;
  for (let offset = 0; offset < max; offset += page) {
    let q = supabase().from("invoices").select("*").eq("store_id", storeId);
    if (opts.from) q = q.gte("created_at", opts.from.toISOString());
    if (opts.to) q = q.lt("created_at", opts.to.toISOString());
    const { data, error } = await q.order("created_at", { ascending: false }).range(offset, Math.min(offset + page, max) - 1);
    fail(error);
    const rows = (data ?? []) as Invoice[];
    out.push(...rows.map(normInvoice));
    if (rows.length < page) break;
  }
  return opts.includeHidden ? out : out.filter((i) => !i.hidden);
}

/** A bill before it's saved (the server gives it a number). */
export type BillDraft = Omit<Invoice, "id" | "number" | "store_id" | "created_at"> & { created_at?: string };

/**
 * Save bills (one, or several for a split bill) and mark the orders they pay for as paid.
 * The database checks permissions, payments, credit and loyalty points.
 */
export async function saveBills(storeId: string, bills: BillDraft[], orderIds: string[] = []): Promise<Invoice[]> {
  if (!bills.length) throw new Error("Nothing to bill");
  if (IS_DEMO) {
    return mutate((db) => {
      const store = db.stores.find((s) => s.id === storeId);
      if (!store) throw new Error("Store not found");
      const out: Invoice[] = [];
      for (const b of bills) {
        if (b.local_id) {
          const ex = db.invoices.find((i) => i.store_id === storeId && i.local_id === b.local_id);
          if (ex) { out.push(normInvoice(ex)); continue; }
        }
        const payments = b.payments?.length ? b.payments : [{ mode: (b.payment_mode === "mixed" ? "cash" : b.payment_mode) as PayMethod, amount: b.total }];
        const paid = payments.reduce((s, p) => s + Number(p.amount), 0);
        if (Math.abs(paid - b.total) > 0.05) throw new Error(`Payments (${paid}) don't add up to the bill total (${b.total}).`);
        const due = payments.filter((p) => p.mode === "due").reduce((s, p) => s + Number(p.amount), 0);
        if (due > 0 && normPhone(b.customer_phone).length !== 10) throw new Error("Add the customer's mobile number to put a bill on credit (due).");
        const lo = settingsOf(store).loyalty;
        const points_earned = lo?.enabled ? Math.floor((Math.max(0, b.total - due) / 100) * (lo.earnPer100 || 0)) : 0;
        if (b.points_redeemed) {
          const c = (db.customers ?? []).find((x) => x.store_id === storeId && x.phone === normPhone(b.customer_phone));
          if (!c || c.points < b.points_redeemed) throw new Error("The customer doesn't have enough loyalty points.");
        }
        demoCheckPrepaid(db, storeId, b.customer_phone, payments);
        const number = Math.max(1000, ...db.invoices.filter((i) => i.store_id === storeId).map((i) => i.number)) + 1;
        const inv: Invoice = {
          ...b, id: uid(), store_id: storeId, number, payments, status: due > 0 ? "due" : "paid", points_earned, hidden: false, voided_at: null, void_reason: "",
          staff_name: demoActor(db, storeId), order_ids: orderIds, created_at: b.created_at ?? new Date().toISOString(),
        };
        delete inv.pending;
        db.invoices.push(inv);
        demoInvoiceEffects(db, inv, 1);
        if (inv.discount > 0) demoAudit(db, storeId, "discount", { bill: inv.number, amount: inv.discount, reason: inv.discount_reason ?? "", total: inv.total });
        out.push(normInvoice(inv));
      }
      if (orderIds.length) {
        db.orders.forEach((o) => {
          if (o.store_id === storeId && orderIds.includes(o.id) && o.payment_status !== "paid" && o.status !== "cancelled") {
            o.payment_status = "paid";
            o.payment_mode = out[0].payment_mode;
            o.paid_at = new Date().toISOString();
          }
        });
      }
      return out;
    });
  }
  const { data, error } = await supabase().rpc("save_invoices", { p_store: storeId, p_bills: bills.map(({ pending: _p, ...b }) => (void _p, b)), p_order_ids: orderIds });
  if (needsUpdate(error, "save_invoices")) throw new Error(DB_UPDATE);
  fail(error);
  return ((data ?? []) as Invoice[]).map(normInvoice);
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
