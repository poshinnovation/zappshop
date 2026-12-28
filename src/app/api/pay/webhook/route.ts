import { createHmac, timingSafeEqual } from "node:crypto";
import { serverClient } from "@/lib/billing-server";
import { reply, serverReady, serverTag, shopKeys, UUID } from "@/lib/shop-server";

/**
 * Webhook for each SHOP's own Razorpay account (event: payment_link.paid).
 * In Razorpay → Settings → Webhooks, the shop adds https://<your domain>/api/pay/webhook
 * with a secret, and saves the same secret in ZappShop → Settings → Online payments.
 */
type Event = {
  event?: string;
  payload?: {
    payment_link?: { entity?: { notes?: Record<string, string> } };
    payment?: { entity?: { id?: string; amount?: number; status?: string; notes?: Record<string, string> } };
  };
};

export async function POST(req: Request) {
  if (!serverReady()) return reply({ error: "not configured" }, 503);
  const raw = await req.text();
  let ev: Event;
  try {
    ev = JSON.parse(raw) as Event;
  } catch {
    return reply({ error: "bad json" }, 400);
  }
  if (ev.event !== "payment_link.paid") return reply({ ok: true, ignored: ev.event ?? "" });

  const notes = ev.payload?.payment_link?.entity?.notes ?? {};
  const store = notes.store_id ?? "";
  if (!UUID.test(store)) return reply({ ok: true, ignored: "not a ZappShop link" });

  try {
    const keys = await shopKeys(store);
    const secret = keys.rzp_webhook_secret ?? "";
    const sig = req.headers.get("x-razorpay-signature") ?? "";
    const want = createHmac("sha256", secret).update(raw).digest("hex");
    if (!secret || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return reply({ error: "bad signature" }, 401);

    const ids = Object.keys(notes).filter((k) => /^o\d+$/.test(k)).flatMap((k) => notes[k].split(",")).filter((x) => UUID.test(x));
    const pay = ev.payload?.payment?.entity;
    if (!ids.length || !pay?.id) return reply({ ok: true, ignored: "no orders" });

    const { data, error } = await serverClient().rpc("settle_online", { p_store: store, p_ids: ids, p_payment: pay.id, p_amount_paise: Math.round(Number(pay.amount) || 0), p_tag: serverTag(store) });
    if (error) {
      console.error("[pay/webhook]", error.message);
      return reply({ error: error.message }, 500); // Razorpay retries
    }
    return reply({ ok: true, result: data });
  } catch (e) {
    console.error("[pay/webhook]", e);
    return reply({ error: "failed" }, 500);
  }
}
