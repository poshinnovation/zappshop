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
