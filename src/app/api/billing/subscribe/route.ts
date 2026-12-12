import { billingConfigured, ensureRazorpayPlan, fail, HttpError, json, KEY_ID, razorpay, TOTAL_COUNT, userClient } from "@/lib/billing-server";
import { firstPayment, offerApplies } from "@/lib/offer-config";
import { applyPromo, normalizeCode, type AppliedPromo } from "@/lib/promo";
import type { PlanId } from "@/lib/types";
import { isPeriod, PERIODS, planPrice, PLANS, type Period } from "@/lib/utils";

const DAY = 86400000;
/** Length of one period in ms (monthly = 30 days, like the database). */
function periodMs(period: Period, from: number) {
  if (period === "monthly") return 30 * DAY;
  const d = new Date(from);
  d.setMonth(d.getMonth() + PERIODS[period].months);
  return d.getTime() - from;
}

/**
 * Start autopay (UPI AutoPay / card auto-debit) for a plan, paid monthly,
 * every 6 months or yearly. The renewal price is always the normal price for
 * that period. The first payment is taken when the owner approves the mandate:
 * - launch offer (monthly only): first month at the offer price;
 * - same plan still paid up: renewals start after the current end date;
 * - switching plan with time left: unused time is carried over (converted at
 *   the two plans' monthly prices), and renewals start after that.
 */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet. Please contact ZappShop support.");
    const body = (await req.json().catch(() => ({}))) as { storeId?: string; plan?: PlanId; period?: string; promo?: string };
    const { storeId, plan } = body;
    const period: Period = isPeriod(body.period) ? body.period : "monthly";
    if (!storeId || (plan !== "starter" && plan !== "pro")) throw new HttpError(400, "Choose a plan.");

    const db = userClient(req);
    const { data: user } = await db.auth.getUser();
    if (!user.user) throw new HttpError(401, "Please log in again.");
    const { data: store } = await db.from("stores").select("id, name, plan, plan_expires_at").eq("id", storeId).maybeSingle();
    if (!store) throw new HttpError(403, "Store not found.");
    const { data: existing } = await db.from("plan_subscriptions").select("*").eq("store_id", storeId).maybeSingle();
    const running = existing && (existing.status === "active" || existing.status === "authenticated");
    const existingPeriod: Period = isPeriod(existing?.period) ? existing.period : "monthly";
    if (running && existing.plan === plan && existingPeriod === period) throw new HttpError(409, "Autopay is already on for this plan.");
    // Switching plan or period: the old autopay is cancelled only after the new one is paid.
    const replaces = running ? existing.subscription_id : "";

    // 6-month / yearly need database update 012; never take money we couldn't switch on.
    if (period !== "monthly") {
      const { error: noPeriods } = await db.from("plan_payments").select("period").limit(1);
      if (noPeriods) throw new HttpError(503, "6-month and yearly plans are being switched on. Please choose monthly for now, or try again in a few minutes.");
    }

    const renew = planPrice(plan, period);
    const planId = await ensureRazorpayPlan(plan, period, PLANS[plan].name, renew * 100);
    const now = Date.now();
    const offerOn = offerApplies(period, now);
    const paidUntil = store.plan_expires_at ? new Date(store.plan_expires_at).getTime() : 0;
    const timeLeft = paidUntil > now && (store.plan === "starter" || store.plan === "pro") ? paidUntil - now : 0;
    // Same plan → keep all remaining time; other plan → convert it at the monthly prices (same rule as the database).
    const carry = !timeLeft ? 0 : store.plan === plan ? timeLeft : Math.round((timeLeft * planPrice(store.plan, "monthly")) / planPrice(plan, "monthly"));

    // Sales-team promo code: checked by the database (valid, not expired, first plan of this store).
    let promo: AppliedPromo | null = null;
    const code = normalizeCode(body.promo ?? "");
    if (code) {
      const { data: check, error } = await db.rpc("check_promo", { p_code: code, p_store: storeId });
      if (error) {
        console.error("[billing] check_promo", error);
        throw new HttpError(503, "Promo codes aren’t switched on yet. Remove the code to continue, or try again later.");
      }
      const c = check as ({ ok: true } & AppliedPromo) | { ok: false; reason: string };
      if (!c.ok) throw new HttpError(400, c.reason);
      promo = { id: c.id, code: c.code, discount_type: c.discount_type, discount_value: Number(c.discount_value) };
    }
    const base = firstPayment(plan, period, now);
    const promoCharge = promo ? applyPromo(base, promo.discount_type, promo.discount_value) : base;

    const sub: Record<string, unknown> = {
      plan_id: planId,
      total_count: TOTAL_COUNT[period], // about 5 years; the owner can stop any time
      quantity: 1,
      customer_notify: 1,
      notes: {
        store_id: store.id, plan, period, store_name: String(store.name).slice(0, 200), user_id: user.user.id,
        ...(replaces ? { replaces } : {}),
        ...(promo ? { promo_id: promo.id, promo_code: promo.code, promo_full: String(base * 100), promo_paid: String(promoCharge * 100) } : {}),
      },
    };
    let firstCharge = renew;
    if (offerOn || carry > 0 || promo) {
      // First period paid now as an upfront amount; renewals start when it (plus any carried-over time) ends.
      firstCharge = promoCharge;
      const startMs = now + carry + periodMs(period, now + carry);
      sub.start_at = Math.floor(startMs / 1000);
      const what = period === "monthly" ? "First month" : period === "half" ? "First 6 months" : "First year";
      const why = [offerOn && "launch offer", promo && `code ${promo.code}`].filter(Boolean).join(", ");
      sub.addons = [{ item: { name: `${what} (${PLANS[plan].name}${why ? `, ${why}` : ""})`, amount: firstCharge * 100, currency: "INR" } }];
    }

    const created = await razorpay<{ id: string }>("/subscriptions", { method: "POST", body: sub });
    return json({
      key: KEY_ID,
      subscriptionId: created.id,
      planName: PLANS[plan].name,
      storeName: store.name,
      email: user.user.email ?? "",
      firstCharge,
      renew,
      period,
      promo: promo?.code ?? null,
    });
  } catch (e) {
    return fail(e);
  }
}
