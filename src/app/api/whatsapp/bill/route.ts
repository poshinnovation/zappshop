import { userClient } from "@/lib/billing-server";
import { reply, serverReady, shopKeys, UUID } from "@/lib/shop-server";

/**
 * Send a bill to the customer on WhatsApp from the SHOP's own WhatsApp Business
 * number (Meta WhatsApp Cloud API). The shop makes an approved message template
 * with 4 variables: {{1}} customer name, {{2}} shop name, {{3}} bill number, {{4}} amount.
 * Body: { invoice_id }. Caller must be signed in and belong to the shop.
 */
export async function POST(req: Request) {
  try {
    if (!serverReady()) return reply({ error: "WhatsApp is not set up on this server." }, 503);
    const { invoice_id } = (await req.json().catch(() => ({}))) as { invoice_id?: string };
    if (!UUID.test(String(invoice_id ?? ""))) return reply({ error: "Bad request" }, 400);

    // Row-level security: only people of this shop can read the bill.
    const db = userClient(req);
    const { data: inv, error } = await db.from("invoices").select("id, store_id, number, total, customer_name, customer_phone, status").eq("id", invoice_id!).maybeSingle();
    if (error || !inv) return reply({ error: "Bill not found" }, 404);
    const phone = String(inv.customer_phone ?? "").replace(/\D/g, "").slice(-10);
    if (phone.length !== 10) return reply({ error: "No mobile number on this bill" }, 400);

    const keys = await shopKeys(inv.store_id as string);
    if (!keys.wa_phone_id || !keys.wa_token || !keys.wa_template) return reply({ error: "Connect WhatsApp Business in Settings first." }, 400);

    const text = (t: string) => ({ type: "text", text: t.slice(0, 200) || "-" });
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(keys.wa_phone_id)}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${keys.wa_token}` },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: `91${phone}`,
        type: "template",
        template: {
          name: keys.wa_template,
          language: { code: keys.wa_lang || "en" },
          components: [{ type: "body", parameters: [text(String(inv.customer_name || "there")), text(keys.store_name ?? ""), text(`#${inv.number}`), text(`₹${Number(inv.total).toFixed(2)}`)] }],
        },
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (!res.ok) return reply({ error: j.error?.message || "WhatsApp didn't accept the message" }, 502);
    return reply({ ok: true });
  } catch (e) {
    console.error("[whatsapp/bill]", e);
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
}
