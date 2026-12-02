import {
  activationTag,
  billingConfigured,
  checkoutSignatureOk,
  fail,
  HttpError,
  json,
  razorpay,
  serverClient,
} from "@/lib/billing-server";

type RzpOrder = { id: string; amount: number; amount_paid: number; status: string; notes: Record<string, string> };

/** Step 2 of an upgrade: check the payment really happened, then switch the plan on. */
export async function POST(req: Request) {
  try {
    if (!billingConfigured()) throw new HttpError(503, "Online payment isn't switched on yet.");
    const b = (await req.json().catch(() => ({}))) as {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };
    const orderId = b.razorpay_order_id ?? "";
    const paymentId = b.razorpay_payment_id ?? "";
    if (!orderId || !paymentId || !b.razorpay_signature || !checkoutSignatureOk(orderId, paymentId, b.razorpay_signature)) {
      throw new HttpError(400, "We couldn't confirm this payment. If money was taken, contact support with your payment ID.");
    }

    // Store, plan and amount come from Razorpay's copy of the order, never from the browser.
    const order = await razorpay<RzpOrder>(`/orders/${encodeURIComponent(orderId)}`);
    const storeId = order.notes?.store_id;
    const plan = order.notes?.plan;
    if (!storeId || (plan !== "starter" && plan !== "pro")) throw new HttpError(400, "This payment isn't for a ZappShop plan.");

    const { data, error } = await serverClient().rpc("activate_plan", {
      p_store: storeId,
      p_plan: plan,
      p_order: orderId,
      p_payment: paymentId,
      p_amount_paise: order.amount,
      p_tag: activationTag(orderId, paymentId, storeId, plan, order.amount),
    });
    if (error) {
      console.error("[billing] activate_plan", error);
      throw new HttpError(500, "Payment received, but we couldn't switch your plan on. We'll fix it — contact support with your payment ID.");
    }
    return json({ ok: true, ...(data as { plan: string; expires_at: string }), paymentId });
  } catch (e) {
    return fail(e);
  }
}
