import { billingConfigured, fail, HttpError, json, razorpay, recordSubscription, subscriptionInfo, userClient } from "@/lib/billing-server";

/** Turn autopay off. The plan stays on until its current end date; no more charges. */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet.");
    const { storeId } = (await req.json().catch(() => ({}))) as { storeId?: string };
    if (!storeId) throw new HttpError(400, "Store missing.");

    // RLS: only the owner (or super admin) can see this row.
    const db = userClient(req);
    const { data: row } = await db.from("plan_subscriptions").select("subscription_id, status").eq("store_id", storeId).maybeSingle();
    if (!row) throw new HttpError(404, "Autopay isn't on for this store.");

    const info = await subscriptionInfo(row.subscription_id);
    if (!info || info.storeId !== storeId) throw new HttpError(403, "Not allowed.");
    if (!["cancelled", "completed", "expired"].includes(info.sub.status)) {
      await razorpay(`/subscriptions/${encodeURIComponent(row.subscription_id)}/cancel`, { method: "POST", body: { cancel_at_cycle_end: 0 } });
    }
    await recordSubscription(storeId, row.subscription_id, info.plan, info.period, info.amount, "cancelled");
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
