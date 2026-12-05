import { activateFromPayment, fail, json, recordSubscription, subscriptionInfo, webhookConfigured, webhookSignatureOk } from "@/lib/billing-server";

/**
 * Razorpay → ZappShop messages (set up in Razorpay → Webhooks):
 *   URL:    https://zappshop.com/api/billing/webhook
 *   Events: payment.captured, subscription.charged, subscription.activated,
 *           subscription.cancelled, subscription.halted, subscription.paused,
 *           subscription.resumed, subscription.completed
 * Monthly autopay charges arrive here. It's also a backup for one-time
 * payments if the owner closed the tab before the payment window finished.
 * Everything is re-checked with Razorpay, so a fake message can't do anything.
 */
type Entity<T> = { entity?: T };
type Event = {
  event?: string;
  payload?: { payment?: Entity<{ id: string }>; subscription?: Entity<{ id: string }> };
};

export async function POST(req: Request) {
  try {
    if (!webhookConfigured()) return json({ error: "not configured" }, 503);
    const raw = await req.text();
    if (!webhookSignatureOk(raw, req.headers.get("x-razorpay-signature") ?? "")) return json({ error: "bad signature" }, 401);

    const ev = JSON.parse(raw) as Event;
    const paymentId = ev.payload?.payment?.entity?.id;
    const subId = ev.payload?.subscription?.entity?.id;

    if ((ev.event === "subscription.charged" || ev.event === "payment.captured") && paymentId) {
      await activateFromPayment(paymentId, subId);
    } else if (ev.event?.startsWith("subscription.") && subId) {
      const info = await subscriptionInfo(subId);
      if (info) await recordSubscription(info.storeId, subId, info.plan, info.period, info.amount, info.sub.status);
    }
    return json({ ok: true });
  } catch (e) {
    // A 5xx makes Razorpay retry later, which is what we want for temporary errors.
    return fail(e);
  }
}
