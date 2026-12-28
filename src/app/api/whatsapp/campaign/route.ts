import { userClient } from "@/lib/billing-server";
import { reply, serverReady, shopKeys, UUID } from "@/lib/shop-server";

/**
 * Bulk WhatsApp offer from the SHOP's own WhatsApp Business number: one
 * Meta-approved template to up to 25 customers per call (the page sends in batches).
 * Body: { store_id, template, lang, withName, to: [{ phone, name }] }. Owner only.
 */
export async function POST(req: Request) {
  try {
    if (!serverReady()) return reply({ error: "WhatsApp is not set up on this server." }, 503);
    const b = (await req.json().catch(() => ({}))) as { store_id?: string; template?: string; lang?: string; withName?: boolean; to?: { phone?: string; name?: string }[] };
    const storeId = String(b.store_id ?? "");
    const template = String(b.template ?? "").trim();
    if (!UUID.test(storeId) || !/^[a-z0-9_]{1,512}$/.test(template) || !Array.isArray(b.to) || b.to.length === 0 || b.to.length > 25) return reply({ error: "Bad request" }, 400);

    // Only the owner can read the shop's private keys row (row-level security).
    const db = userClient(req);
    const { data: own, error } = await db.from("store_secrets").select("store_id").eq("store_id", storeId).maybeSingle();
    if (error || !own) return reply({ error: "Only the shop owner can send offers." }, 403);

    const keys = await shopKeys(storeId);
    if (!keys.wa_phone_id || !keys.wa_token) return reply({ error: "Connect WhatsApp Business in Settings first." }, 400);

    let sent = 0;
    const failed: { phone: string; error: string }[] = [];
    for (const c of b.to) {
      const phone = String(c.phone ?? "").replace(/\D/g, "").slice(-10);
      if (phone.length !== 10) { failed.push({ phone, error: "Not a 10-digit number" }); continue; }
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(keys.wa_phone_id)}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${keys.wa_token}` },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: `91${phone}`,
          type: "template",
          template: {
            name: template,
            language: { code: String(b.lang || "en").slice(0, 10) },
            ...(b.withName ? { components: [{ type: "body", parameters: [{ type: "text", text: String(c.name || "there").replace(/\s+/g, " ").slice(0, 60) }] }] } : {}),
          },
        }),
      });
      if (res.ok) sent++;
      else {
        const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        failed.push({ phone, error: j.error?.message || `WhatsApp error ${res.status}` });
        // Wrong token / template: no point trying the rest.
        if (res.status === 401 || /template/i.test(j.error?.message ?? "")) break;
      }
    }
    return reply({ sent, failed });
  } catch (e) {
    console.error("[whatsapp/campaign]", e);
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
}
