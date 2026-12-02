import { billingConfigured, ensureRazorpayPlan, fail, HttpError, json, KEY_ID, razorpay, userClient } from "@/lib/billing-server";
import { chargeFor, OFFER_END } from "@/lib/offer-config";
import type { PlanId } from "@/lib/types";
import { PLANS } from "@/lib/utils";

/**
 * Start autopay (UPI AutoPay / card auto-debit) for a plan.
 * The monthly price is always the normal price. While the launch offer runs,
 * the first month is charged at the offer price when the owner approves the
 * mandate, and the normal monthly charges start 30 days later.
 */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet. Please contact ZappShop support.");
    const { storeId, plan } = (await req.json().catch(() => ({}))) as { storeId?: string; plan?: PlanId };
    if (!storeId || (plan !== "starter" && plan !== "pro")) throw new HttpError(400, "Choose a plan.");

    const db = userClient(req);
    const { data: user } = await db.auth.getUser();
    if (!user.user) throw new HttpError(401, "Please log in again.");
    const { data: store } = await db.from("stores").select("id, name, plan, plan_expires_at").eq("id", storeId).maybeSingle();
    if (!store) throw new HttpError(403, "Store not found.");
    const { data: existing } = await db.from("plan_subscriptions").select("status, plan, subscription_id").eq("store_id", storeId).maybeSingle();
    const running = existing && (existing.status === "active" || existing.status === "authenticated");
    if (running && existing.plan === plan) throw new HttpError(409, "Autopay is already on for this plan.");
    // Switching plans: the old autopay is cancelled only after the new one is paid.
    const replaces = running ? existing.subscription_id : "";

    const full = PLANS[plan].price;
    const planId = await ensureRazorpayPlan(plan, PLANS[plan].name, full * 100);
    const now = Date.now();
    const offerOn = now < OFFER_END;
    // If the same plan is still paid up, the first auto-charge waits until it ends.
    const paidUntil = store.plan === plan && store.plan_expires_at ? new Date(store.plan_expires_at).getTime() : 0;

    const body: Record<string, unknown> = {
      plan_id: planId,
      total_count: 60, // up to 5 years; the owner can stop any time
      quantity: 1,
      customer_notify: 1,
      notes: { store_id: store.id, plan, store_name: String(store.name).slice(0, 200), user_id: user.user.id, ...(replaces ? { replaces } : {}) },
    };
    let firstCharge = full;
    if (offerOn || paidUntil > now) {
      // First month now (offer price if running) as an upfront amount; monthly charges start 30 days later.
      firstCharge = chargeFor(full, now);
      const startMs = Math.max(paidUntil, now) + 30 * 86400000;
      body.start_at = Math.floor(startMs / 1000);
      body.addons = [{ item: { name: offerOn ? `First month (${PLANS[plan].name}, launch offer)` : `First month (${PLANS[plan].name})`, amount: firstCharge * 100, currency: "INR" } }];
    }

    const sub = await razorpay<{ id: string }>("/subscriptions", { method: "POST", body });
    return json({
      key: KEY_ID,
      subscriptionId: sub.id,
      planName: PLANS[plan].name,
      storeName: store.name,
      email: user.user.email ?? "",
      firstCharge,
      monthly: full,
    });
  } catch (e) {
    return fail(e);
  }
}
