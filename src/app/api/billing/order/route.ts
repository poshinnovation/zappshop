import { billingConfigured, fail, HttpError, json, KEY_ID, razorpay, userClient } from "@/lib/billing-server";
import { firstPayment } from "@/lib/offer-config";
import type { PlanId } from "@/lib/types";
import { isPeriod, PLANS, type Period } from "@/lib/utils";

/** Step 1 of an upgrade: create a Razorpay order for the signed-in owner's store. */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet. Please contact ZappShop support.");
    const body = (await req.json().catch(() => ({}))) as { storeId?: string; plan?: PlanId; period?: string };
    const { storeId, plan } = body;
    const period: Period = isPeriod(body.period) ? body.period : "monthly";
    if (!storeId || (plan !== "starter" && plan !== "pro")) throw new HttpError(400, "Choose a plan.");

    // RLS only returns the store if this user owns it (or is super admin).
    const db = userClient(req);
    const { data: user } = await db.auth.getUser();
    if (!user.user) throw new HttpError(401, "Please log in again.");
    const { data: store } = await db.from("stores").select("id, name").eq("id", storeId).maybeSingle();
    if (!store) throw new HttpError(403, "Store not found.");

    if (period !== "monthly") {
      const { error: noPeriods } = await db.from("plan_payments").select("period").limit(1);
      if (noPeriods) throw new HttpError(503, "6-month and yearly plans are being switched on. Please choose monthly for now, or try again in a few minutes.");
    }
    const rupees = firstPayment(plan, period);
    const amount = rupees * 100;
    const order = await razorpay<{ id: string; amount: number; currency: string }>("/orders", {
      method: "POST",
      body: {
        amount,
        currency: "INR",
        receipt: `zs_${Date.now().toString(36)}`,
        notes: { store_id: store.id, plan, period, store_name: String(store.name).slice(0, 200), user_id: user.user.id },
      },
    });

    return json({
      key: KEY_ID,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      planName: PLANS[plan].name,
      period,
      storeName: store.name,
      email: user.user.email ?? "",
    });
  } catch (e) {
    return fail(e);
  }
}
