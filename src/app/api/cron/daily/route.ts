import { serverClient } from "@/lib/billing-server";
import { reply, serverReady, serverTagAll } from "@/lib/shop-server";

/**
 * Nightly job (vercel.json → crons, about 11 pm India time): sends each shop
 * that turned on "Daily sales summary" its day's numbers on WhatsApp, from the
 * shop's own WhatsApp Business number, using its approved template with 5 variables:
 * {{1}} shop, {{2}} date, {{3}} sales, {{4}} bills, {{5}} payments / expenses.
 * Vercel calls it with "Authorization: Bearer <CRON_SECRET>".
 */
type Row = {
  store_id: string; name: string; cfg: { on?: boolean; template?: string } | null; wa_phone_id: string; wa_token: string; wa_lang: string; summary_phone: string;
  bills: number; sales: number; modes: Record<string, number>; expenses: number; cancelled: number;
};

const LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", due: "Credit", online: "Online", wallet: "Wallet", gift: "Gift card" };
const rs = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return reply({ error: "Not allowed" }, 401);
  if (!serverReady()) return reply({ error: "ZAPPSHOP_PAYMENT_SECRET is not set" }, 503);

  // The India date that is ending now (or ?day=YYYY-MM-DD).
  const q = new URL(req.url).searchParams.get("day");
  const day = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const { data, error } = await serverClient().rpc("daily_summaries_server", { p_day: day, p_tag: serverTagAll() });
  if (error) return reply({ error: error.message }, 500);

  const pretty = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  let sent = 0;
  const failed: string[] = [];
  for (const r of (data ?? []) as Row[]) {
    const phone = String(r.summary_phone ?? "").replace(/\D/g, "").slice(-10);
    const template = r.cfg?.template?.trim();
    if (phone.length !== 10 || !template) continue;
    const pays = Object.entries(r.modes ?? {}).filter(([, v]) => Number(v) > 0).sort((a, b) => Number(b[1]) - Number(a[1])).map(([k, v]) => `${LABEL[k] ?? k} ${rs(v)}`).join(", ");
    const extra = [pays || "No sales", r.expenses > 0 ? `expenses ${rs(r.expenses)}` : "", r.cancelled > 0 ? `${r.cancelled} cancelled` : ""].filter(Boolean).join(" · ");
    const text = (t: string) => ({ type: "text", text: t.replace(/\s+/g, " ").slice(0, 300) || "-" });
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(r.wa_phone_id)}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${r.wa_token}` },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: `91${phone}`,
        type: "template",
        template: { name: template, language: { code: r.wa_lang || "en" }, components: [{ type: "body", parameters: [text(r.name), text(pretty), text(rs(r.sales)), text(String(r.bills)), text(extra)] }] },
      }),
    });
    if (res.ok) sent++;
    else failed.push(r.store_id);
  }
  return reply({ day, sent, failed: failed.length });
}
