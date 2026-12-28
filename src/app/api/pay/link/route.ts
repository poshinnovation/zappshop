import { serverClient } from "@/lib/billing-server";
import { reply, serverReady, serverTag, shopKeys, UUID } from "@/lib/shop-server";

/**
 * Make a Razorpay payment link for a table's open orders, with the SHOP's own
 * Razorpay account. When the customer pays, /api/pay/webhook makes the bill.
 * Body: { store_id, order_ids: [...] }. The amount always comes from the database.
 */
export async function POST(req: Request) {
  try {
    if (!serverReady()) return reply({ error: "Online payments are not set up on this server (ZAPPSHOP_PAYMENT_SECRET)." }, 503);
    const body = (await req.json().catch(() => ({}))) as { store_id?: string; order_ids?: string[] };
    const store = String(body.store_id ?? "");
    const ids = [...new Set((body.order_ids ?? []).map(String))].filter((x) => UUID.test(x));
    if (!UUID.test(store) || !ids.length || ids.length > 80) return reply({ error: "Bad request" }, 400);

    const keys = await shopKeys(store);
    if (!keys.rzp_key_id || !keys.rzp_key_secret) return reply({ error: "This shop hasn't connected Razorpay yet." }, 400);

    const { data: due, error } = await serverClient().rpc("orders_due_server", { p_store: store, p_ids: ids, p_tag: serverTag(store) });
    if (error) return reply({ error: error.message }, 400);
    const amount = Number(due);
    if (!(amount >= 1)) return reply({ error: "Nothing left to pay on this bill." }, 400);

    // Order ids go in the notes (15 notes × 256 characters), 6 per note.
    const notes: Record<string, string> = { store_id: store };
    for (let i = 0; i < ids.length; i += 6) notes[`o${i / 6}`] = ids.slice(i, i + 6).join(",");
    if (Object.keys(notes).length > 15) return reply({ error: "Too many orders for one link" }, 400);

    const origin = new URL(req.url).origin;
    const res = await fetch("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Basic ${Buffer.from(`${keys.rzp_key_id}:${keys.rzp_key_secret}`).toString("base64")}` },
      body: JSON.stringify({
        amount: Math.round(amount * 100),
        currency: "INR",
        accept_partial: false,
        description: `${keys.store_name ?? "Bill"}`.slice(0, 2048),
        notes,
        reminder_enable: false,
        callback_url: `${origin}/api/pay/done`,
        callback_method: "get",
      }),
    });
    const link = (await res.json().catch(() => ({}))) as { short_url?: string; error?: { description?: string } };
    if (!res.ok || !link.short_url) return reply({ error: link.error?.description || "Razorpay didn't make the link. Check the shop's Razorpay keys." }, 502);
    return reply({ url: link.short_url, amount });
  } catch (e) {
    console.error("[pay/link]", e);
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
}
