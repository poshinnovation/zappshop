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

/** Proof for the database that this server verified the payment. */
export function activationTag(orderId: string, paymentId: string, storeId: string, plan: string, amountPaise: number) {
  return hmacHex(PAYMENT_SECRET, [orderId, paymentId, storeId, plan, String(amountPaise)].join("|"));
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

type RzpPlan = { id: string; item: { amount: number }; notes?: Record<string, string> | [] };
export type RzpSubscription = { id: string; plan_id: string; status: string; notes?: Record<string, string> | []; current_end?: number | null };
type RzpPayment = { id: string; amount: number; status: string; order_id?: string | null; invoice_id?: string | null };
type RzpOrder = { id: string; amount: number; notes?: Record<string, string> | [] };

const notesOf = (x: { notes?: Record<string, string> | [] }) => (Array.isArray(x.notes) ? {} : (x.notes ?? {}));

/** Find (or create once) the monthly Razorpay plan for this ZappShop plan at this price. */
export async function ensureRazorpayPlan(plan: Plan, name: string, amountPaise: number): Promise<string> {
  const list = await razorpay<{ items: RzpPlan[] }>("/plans?count=100");
  const found = list.items.find((p) => notesOf(p).zappshop === plan && p.item.amount === amountPaise);
  if (found) return found.id;
  const created = await razorpay<RzpPlan>("/plans", {
    method: "POST",
    body: { period: "monthly", interval: 1, item: { name: `ZappShop ${name}`, amount: amountPaise, currency: "INR" }, notes: { zappshop: plan } },
  });
  return created.id;
}

export async function recordSubscription(storeId: string, sub: string, plan: Plan, amountPaise: number, status: string) {
  const tag = hmacHex(PAYMENT_SECRET, ["sub", storeId, sub, plan, String(amountPaise), status].join("|"));
  const { error } = await serverClient().rpc("record_subscription", {
    p_store: storeId, p_sub: sub, p_plan: plan, p_amount_paise: amountPaise, p_status: status, p_tag: tag,
  });
  if (error) console.error("[billing] record_subscription", error);
}

async function activate(storeId: string, plan: Plan, key: string, paymentId: string, amountPaise: number) {
  const { data, error } = await serverClient().rpc("activate_plan", {
    p_store: storeId, p_plan: plan, p_order: key, p_payment: paymentId, p_amount_paise: amountPaise,
    p_tag: activationTag(key, paymentId, storeId, plan, amountPaise),
  });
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
  return { sub, storeId: n.store_id, plan: n.plan as Plan, amount: rzpPlan.item.amount, replaces: n.replaces ?? "" };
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
 * Switch a plan on (or add 30 days) for one Razorpay payment. Works out what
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
    const out = await activate(info.storeId, info.plan, `pay:${pay.id}`, pay.id, pay.amount);
    if (info.replaces) await cancelReplaced(info.replaces, info.storeId);
    await recordSubscription(info.storeId, subId, info.plan, info.amount, info.sub.status === "created" ? "authenticated" : info.sub.status);
    return out;
  }
  if (pay.order_id) {
    const order = await razorpay<RzpOrder>(`/orders/${encodeURIComponent(pay.order_id)}`);
    const n = notesOf(order);
    if (!n.store_id || !isPlan(n.plan)) return null;
    return activate(n.store_id, n.plan, order.id, pay.id, order.amount);
  }
  return null;
}
