/**
 * Server-only helpers for plan payments. Never import this from a page.
 *
 * Needs three Vercel environment variables:
 *   RAZORPAY_KEY_ID          rzp_test_… / rzp_live_…   (from Razorpay → API keys)
 *   RAZORPAY_KEY_SECRET      the Key Secret            (from Razorpay → API keys)
 *   ZAPPSHOP_PAYMENT_SECRET  shown when you run supabase/004_plan_payments.sql
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { isPeriod, type Period } from "./utils";

export const KEY_ID = process.env.RAZORPAY_KEY_ID ?? "";
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";
const PAYMENT_SECRET = process.env.ZAPPSHOP_PAYMENT_SECRET ?? "";

export function billingConfigured() {
  return Boolean(KEY_ID && KEY_SECRET && PAYMENT_SECRET && SUPABASE_URL && SUPABASE_ANON_KEY);
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error("[billing]", e);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

/** Supabase client acting as the signed-in user (RLS applies). */
export function userClient(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Please log in again.");
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Plain server client (no user). Used only to call activate_plan. */
export function serverClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function razorpay<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("[razorpay]", res.status, data);
    throw new HttpError(502, "Payment service is not responding. Please try again.");
  }
  return data as T;
}

function hmacHex(key: string, msg: string) {
  return createHmac("sha256", key).update(msg).digest("hex");
}

function sameHex(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Razorpay's checkout signature: HMAC(order_id|payment_id, key secret). */
export function checkoutSignatureOk(orderId: string, paymentId: string, signature: string) {
  return sameHex(hmacHex(KEY_SECRET, `${orderId}|${paymentId}`), signature);
}

/** Proof for the database that this server verified the payment (012: includes the period). */
export function activationTag(orderId: string, paymentId: string, storeId: string, plan: string, period: Period, amountPaise: number) {
  return hmacHex(PAYMENT_SECRET, [orderId, paymentId, storeId, plan, period, String(amountPaise)].join("|"));
}
/** Same proof for the pre-012 database function (monthly only). */
function legacyActivationTag(orderId: string, paymentId: string, storeId: string, plan: string, amountPaise: number) {
  return hmacHex(PAYMENT_SECRET, [orderId, paymentId, storeId, plan, String(amountPaise)].join("|"));
}
/** True when the database doesn't have the 012 functions yet. */
function missingFn(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === "PGRST202" || /could not find the function/i.test(error.message ?? ""));
}

/* ------------------------------------------------------------------ */
/* Autopay (Razorpay Subscriptions) + webhook                          */
/* ------------------------------------------------------------------ */

const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";

export function webhookConfigured() {
  return billingConfigured() && Boolean(WEBHOOK_SECRET);
}

/** Razorpay's webhook signature: HMAC(raw body, webhook secret). */
export function webhookSignatureOk(rawBody: string, signature: string) {
  return Boolean(WEBHOOK_SECRET && signature) && sameHex(hmacHex(WEBHOOK_SECRET, rawBody), signature);
}

/** Checkout signature for a subscription: HMAC(payment_id|subscription_id, key secret). */
export function subscriptionSignatureOk(paymentId: string, subscriptionId: string, signature: string) {
  return sameHex(hmacHex(KEY_SECRET, `${paymentId}|${subscriptionId}`), signature);
}

type Plan = "starter" | "pro";
const isPlan = (p: unknown): p is Plan => p === "starter" || p === "pro";

type RzpPlan = { id: string; period: string; interval: number; item: { amount: number }; notes?: Record<string, string> | [] };
export type RzpSubscription = { id: string; plan_id: string; status: string; notes?: Record<string, string> | []; current_end?: number | null };
type RzpPayment = { id: string; amount: number; status: string; order_id?: string | null; invoice_id?: string | null };
type RzpOrder = { id: string; amount: number; notes?: Record<string, string> | [] };

const notesOf = (x: { notes?: Record<string, string> | [] }) => (Array.isArray(x.notes) ? {} : (x.notes ?? {}));

/** Razorpay billing cycle for each ZappShop period. */
const CYCLE: Record<Period, { period: "monthly" | "yearly"; interval: number }> = {
  monthly: { period: "monthly", interval: 1 },
  half: { period: "monthly", interval: 6 },
  yearly: { period: "yearly", interval: 1 },
};
/** Which ZappShop period a Razorpay plan is (works for plans made before 6-month/yearly existed). */
function periodOfRzpPlan(p: RzpPlan): Period {
  const n = notesOf(p).period;
  if (isPeriod(n)) return n;
  if (p.period === "yearly") return "yearly";
  if (p.period === "monthly" && p.interval === 6) return "half";
  return "monthly";
}
/** How many charges a subscription may make (about 5 years; the owner can stop any time). */
export const TOTAL_COUNT: Record<Period, number> = { monthly: 60, half: 10, yearly: 5 };

/** Find (or create once) the Razorpay plan for this ZappShop plan, period and price. */
export async function ensureRazorpayPlan(plan: Plan, period: Period, name: string, amountPaise: number): Promise<string> {
  const cycle = CYCLE[period];
  const list = await razorpay<{ items: RzpPlan[] }>("/plans?count=100");
  const found = list.items.find(
    (p) => notesOf(p).zappshop === plan && p.item.amount === amountPaise && p.period === cycle.period && p.interval === cycle.interval,
  );
  if (found) return found.id;
  const label = period === "monthly" ? "monthly" : period === "half" ? "every 6 months" : "yearly";
  const created = await razorpay<RzpPlan>("/plans", {
    method: "POST",
    body: { ...cycle, item: { name: `ZappShop ${name} (${label})`, amount: amountPaise, currency: "INR" }, notes: { zappshop: plan, period } },
  });
  return created.id;
}

export async function recordSubscription(storeId: string, sub: string, plan: Plan, period: Period, amountPaise: number, status: string) {
  const tag = hmacHex(PAYMENT_SECRET, ["sub", storeId, sub, plan, period, String(amountPaise), status].join("|"));
  const { error } = await serverClient().rpc("record_subscription", {
    p_store: storeId, p_sub: sub, p_plan: plan, p_period: period, p_amount_paise: amountPaise, p_status: status, p_tag: tag,
  });
  if (missingFn(error) && period === "monthly") {
    const old = hmacHex(PAYMENT_SECRET, ["sub", storeId, sub, plan, String(amountPaise), status].join("|"));
    const r = await serverClient().rpc("record_subscription", { p_store: storeId, p_sub: sub, p_plan: plan, p_amount_paise: amountPaise, p_status: status, p_tag: old });
    if (r.error) console.error("[billing] record_subscription (old)", r.error);
    return;
  }
  if (error) console.error("[billing] record_subscription", error);
}

async function activate(storeId: string, plan: Plan, period: Period, key: string, paymentId: string, amountPaise: number) {
  let { data, error } = await serverClient().rpc("activate_plan", {
    p_store: storeId, p_plan: plan, p_period: period, p_order: key, p_payment: paymentId, p_amount_paise: amountPaise,
    p_tag: activationTag(key, paymentId, storeId, plan, period, amountPaise),
  });
  // Database not updated to 012 yet: monthly payments still work with the old function.
  if (missingFn(error) && period === "monthly") {
    ({ data, error } = await serverClient().rpc("activate_plan", {
      p_store: storeId, p_plan: plan, p_order: key, p_payment: paymentId, p_amount_paise: amountPaise,
      p_tag: legacyActivationTag(key, paymentId, storeId, plan, amountPaise),
    }));
  }
  if (error) {
    console.error("[billing] activate_plan", error);
    throw new HttpError(500, "Payment received, but we couldn't switch your plan on. We'll fix it — contact support with your payment ID.");
  }
  return data as { plan: Plan; expires_at: string; repeat: boolean };
}

/** Store + plan behind a subscription, read from Razorpay (never from the browser). */
export async function subscriptionInfo(subId: string) {
  const sub = await razorpay<RzpSubscription>(`/subscriptions/${encodeURIComponent(subId)}`);
  const n = notesOf(sub);
  if (!n.store_id || !isPlan(n.plan)) return null;
  const rzpPlan = await razorpay<RzpPlan>(`/plans/${encodeURIComponent(sub.plan_id)}`);
  const period: Period = isPeriod(n.period) ? n.period : periodOfRzpPlan(rzpPlan);
  return { sub, storeId: n.store_id, plan: n.plan as Plan, period, amount: rzpPlan.item.amount, replaces: n.replaces ?? "", notes: n };
}

/**
 * The shop paid with a sales-team promo code: record it (once per store) so the
 * admin sees which salesperson brought the shop and the commission owed.
 * Amounts come from the subscription notes the server wrote, never from the browser.
 */
async function recordPromo(storeId: string, subId: string, paymentId: string, plan: Plan, period: Period, n: Record<string, string>) {
  if (!n.promo_id) return;
  const full = Number(n.promo_full);
  const paid = Number(n.promo_paid);
  if (!Number.isFinite(full) || !Number.isFinite(paid)) return;
  const tag = hmacHex(PAYMENT_SECRET, ["promo", storeId, n.promo_id, subId, paymentId, plan, period, String(full), String(paid)].join("|"));
  const { error } = await serverClient().rpc("record_promo", {
    p_store: storeId, p_promo: n.promo_id, p_sub: subId, p_payment: paymentId, p_plan: plan, p_period: period,
    p_full_paise: full, p_paid_paise: paid, p_tag: tag,
  });
  if (error) console.error("[billing] record_promo", error);
}

/** After a plan switch is paid, stop the old autopay (only if it belongs to the same store). */
async function cancelReplaced(oldSubId: string, storeId: string) {
  try {
    const old = await subscriptionInfo(oldSubId);
    if (!old || old.storeId !== storeId) return;
    if (["created", "authenticated", "active", "pending", "halted", "paused"].includes(old.sub.status)) {
      await razorpay(`/subscriptions/${encodeURIComponent(oldSubId)}/cancel`, { method: "POST", body: { cancel_at_cycle_end: 0 } });
    }
  } catch (e) {
    console.error("[billing] cancel replaced subscription", oldSubId, e);
  }
}

/**
 * Switch a plan on (or add its period: 30 days / 6 months / 1 year) for one Razorpay payment. Works out what
 * the payment was for by asking Razorpay. Safe to call many times for the same
 * payment — the checkout and the webhook both call it.
 */
export async function activateFromPayment(paymentId: string, knownSubId?: string) {
  const pay = await razorpay<RzpPayment>(`/payments/${encodeURIComponent(paymentId)}`);
  if (pay.status !== "captured" && pay.status !== "authorized") return null;
  // Ignore tiny mandate-verification charges (₹1–₹5); a plan month is never under ₹50.
  if (pay.amount < 5000) return null;

  let subId = knownSubId ?? "";
  if (!subId && pay.invoice_id) {
    const inv = await razorpay<{ subscription_id?: string | null }>(`/invoices/${encodeURIComponent(pay.invoice_id)}`).catch(() => null);
    subId = inv?.subscription_id ?? "";
  }
  if (subId) {
    const info = await subscriptionInfo(subId);
    if (!info) return null;
    const out = await activate(info.storeId, info.plan, info.period, `pay:${pay.id}`, pay.id, pay.amount);
    if (info.replaces) await cancelReplaced(info.replaces, info.storeId);
    await recordPromo(info.storeId, subId, pay.id, info.plan, info.period, info.notes);
    await recordSubscription(info.storeId, subId, info.plan, info.period, info.amount, info.sub.status === "created" ? "authenticated" : info.sub.status);
    return out;
  }
  if (pay.order_id) {
    const order = await razorpay<RzpOrder>(`/orders/${encodeURIComponent(pay.order_id)}`);
    const n = notesOf(order);
    if (!n.store_id || !isPlan(n.plan)) return null;
    return activate(n.store_id, n.plan, isPeriod(n.period) ? n.period : "monthly", order.id, pay.id, order.amount);
  }
  return null;
}
