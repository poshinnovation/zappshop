"use client";

import { updateStore } from "./api";
import { IS_DEMO } from "./config";
import { supabase } from "./supabase";
import type { PlanId, Store } from "./types";

type OrderInfo = { key: string; orderId: string; amount: number; currency: string; planName: string; storeName: string; email: string };
type SubInfo = { key: string; subscriptionId: string; planName: string; storeName: string; email: string; firstCharge: number; monthly: number };
type RzpSuccess = { razorpay_payment_id: string; razorpay_signature: string; razorpay_order_id?: string; razorpay_subscription_id?: string };

/** Autopay mandate for a store, as last reported by Razorpay. */
export type Autopay = { plan: PlanId; amount: number; status: string; subscription_id: string };
type RzpInstance = { open: () => void; on: (ev: string, fn: (r: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RzpInstance;
  }
}

export type PlanResult = { plan: PlanId; expires_at: string; paymentId: string } | null;

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't open the payment window. Check your internet and try again."));
    document.body.appendChild(s);
  });
}

async function call<T>(path: string, body: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(body),
  });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error || "Something went wrong. Please try again.");
  return out;
}

/**
 * Pay for a plan. Resolves with the new plan once it's switched on,
 * or null if the owner closed the payment window.
 */
export async function buyPlan(store: Store, plan: PlanId, ownerName?: string, autopay = false): Promise<PlanResult> {
  if (IS_DEMO) {
    // Demo database: no real payment, just switch the plan.
    const base = store.plan === plan && store.plan_expires_at && new Date(store.plan_expires_at).getTime() > Date.now()
      ? new Date(store.plan_expires_at).getTime()
      : Date.now();
    const expires_at = new Date(base + 30 * 86400000).toISOString();
    await updateStore(store.id, { plan, plan_expires_at: expires_at });
    return { plan, expires_at, paymentId: "demo" };
  }

  const [info] = await Promise.all([
    autopay
      ? call<SubInfo>("/api/billing/subscribe", { storeId: store.id, plan })
      : call<OrderInfo>("/api/billing/order", { storeId: store.id, plan }),
    loadCheckout(),
  ]);
  const sub = "subscriptionId" in info ? info : null;
  const order = "orderId" in info ? info : null;

  const paid = await new Promise<RzpSuccess | null>((resolve, reject) => {
    // Razorpay lets the owner retry inside the window after a failed attempt,
    // so a failure only counts if they then close the window.
    let failed = "";
    const rzp = new window.Razorpay!({
      key: info.key,
      ...(sub
        ? { subscription_id: sub.subscriptionId, description: `${sub.planName} plan · autopay ₹${sub.monthly.toLocaleString("en-IN")}/month · ${sub.storeName}` }
        : { order_id: order!.orderId, amount: order!.amount, currency: order!.currency, description: `${order!.planName} plan · 30 days · ${order!.storeName}` }),
      name: "ZappShop",
      prefill: { email: info.email, name: ownerName ?? "" },
      notes: { store: info.storeName },
      theme: { color: "#9333EA" },
      handler: (r: RzpSuccess) => resolve(r),
      modal: { ondismiss: () => (failed ? reject(new Error(failed)) : resolve(null)), confirm_close: true },
    });
    rzp.on("payment.failed", (r) => {
      failed = `${r.error?.description || "Payment failed."} No money was taken — please try again.`;
    });
    rzp.open();
  });
  if (!paid) return null;

  const done = await call<{ plan: PlanId; expires_at: string; paymentId: string }>("/api/billing/verify", paid);
  return { plan: done.plan, expires_at: done.expires_at, paymentId: done.paymentId };
}

/** Current autopay for the store (null if never set up, or in demo mode). */
export async function getAutopay(storeId: string): Promise<Autopay | null> {
  if (IS_DEMO) return null;
  const { data } = await supabase().from("plan_subscriptions").select("plan, amount, status, subscription_id").eq("store_id", storeId).maybeSingle();
  return data ? { ...(data as Autopay), amount: Number(data.amount) } : null;
}

/** Stop future auto-charges. The plan stays on until its end date. */
export async function cancelAutopay(storeId: string): Promise<void> {
  await call("/api/billing/cancel", { storeId });
}
