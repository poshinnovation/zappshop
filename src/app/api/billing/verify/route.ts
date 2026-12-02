import {
  activateFromPayment,
  billingConfigured,
  checkoutSignatureOk,
  fail,
  HttpError,
  json,
  subscriptionSignatureOk,
} from "@/lib/billing-server";

/**
 * After the Razorpay window says "paid": check the signature, then switch the
 * plan on. Store, plan and amount always come from Razorpay, never the browser.
 * Handles one-time payments (order) and autopay sign-ups (subscription).
 */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet.");
    const b = (await req.json().catch(() => ({}))) as {
      razorpay_order_id?: string;
      razorpay_subscription_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };
    const paymentId = b.razorpay_payment_id ?? "";
    const sig = b.razorpay_signature ?? "";
    const bad = new HttpError(400, "We couldn't confirm this payment. If money was taken, contact support with your payment ID.");
    if (!paymentId || !sig) throw bad;

    let subId: string | undefined;
    if (b.razorpay_subscription_id) {
      if (!subscriptionSignatureOk(paymentId, b.razorpay_subscription_id, sig)) throw bad;
      subId = b.razorpay_subscription_id;
    } else if (!b.razorpay_order_id || !checkoutSignatureOk(b.razorpay_order_id, paymentId, sig)) {
      throw bad;
    }

    const done = await activateFromPayment(paymentId, subId);
    if (!done) throw new HttpError(400, "This payment isn't for a ZappShop plan, or it hasn't gone through yet.");
    return json({ ok: true, plan: done.plan, expires_at: done.expires_at, paymentId });
  } catch (e) {
    return fail(e);
  }
}
