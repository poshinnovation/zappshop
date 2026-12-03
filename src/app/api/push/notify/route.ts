import { createHmac, timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { serverClient } from "@/lib/billing-server";
import { VAPID_PUBLIC_KEY } from "@/lib/push-config";

/**
 * Called by the database (supabase/009) when a new order arrives or a table
 * asks for the bill. Sends a push notification to the store's kitchen devices
 * and the owner's phone, even if the app is closed.
 */
type Sub = { endpoint: string; p256dh: string; auth: string; kind: "owner" | "kitchen" };
type Body = {
  kind?: "order" | "bill";
  store_id?: string;
  number?: number;
  table?: string | null;
  lines?: { qty?: number; name?: string }[];
  total?: number;
  ts?: number;
  sig?: string;
  subs?: Sub[];
};

const SECRET = process.env.ZAPPSHOP_PAYMENT_SECRET ?? "";
const PRIVATE = process.env.VAPID_PRIVATE_KEY ?? "";
const seen = new Set<string>(); // same message twice on one server → send once

const hmac = (msg: string) => createHmac("sha256", SECRET).update(msg).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function POST(req: Request) {
  if (!SECRET || !PRIVATE) return Response.json({ error: "push not configured" }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const { kind, store_id, number, ts, sig } = b;
  if (!kind || !store_id || number === undefined || !ts || !sig) return Response.json({ error: "bad request" }, { status: 400 });
  if (Math.abs(Date.now() / 1000 - ts) > 300) return Response.json({ error: "expired" }, { status: 401 });
  if (!same(hmac(`${kind}|${store_id}|${number}|${ts}`), sig)) return Response.json({ error: "bad signature" }, { status: 401 });
  if (seen.has(sig)) return Response.json({ ok: true, repeat: true });
  seen.add(sig);
  if (seen.size > 500) seen.clear();

  webpush.setVapidDetails("https://zappshop.com", VAPID_PUBLIC_KEY, PRIVATE);
  const where = b.table ? `Table ${b.table}` : "Counter";
  const items = (b.lines ?? [])
    .filter((l) => l && l.name)
    .map((l) => `${l.qty ?? 1}× ${l.name}`)
    .join(", ");
  const subs = (b.subs ?? []).slice(0, 50);

  const results = await Promise.allSettled(
    subs.map((s) => {
      const payload = JSON.stringify(
        kind === "order"
          ? { title: `🔔 New order #${number} · ${where}`, body: items || "Open to see the order", tag: `order-${store_id}-${number}`, url: s.kind === "kitchen" ? "/kitchen" : "/dashboard/orders" }
          : { title: `🧾 ${where} asked for the bill`, body: "Collect payment, then mark it paid.", tag: `bill-${store_id}-${number}`, url: s.kind === "kitchen" ? "/kitchen" : "/dashboard/orders" },
      );
      return webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 300, urgency: "high" });
    }),
  );

  // Remove devices whose push address no longer exists (app uninstalled, permission removed).
  const gone = subs.filter((_, i) => {
    const r = results[i];
    return r.status === "rejected" && [404, 410].includes((r.reason as { statusCode?: number })?.statusCode ?? 0);
  });
  const now = Math.floor(Date.now() / 1000);
  await Promise.allSettled(
    gone.map(async (s) => {
      await serverClient().rpc("push_forget", { p_endpoint: s.endpoint, p_ts: now, p_sig: hmac(`forget|${s.endpoint}|${now}`) });
    }),
  );

  return Response.json({ ok: true, sent: results.filter((r) => r.status === "fulfilled").length, failed: results.filter((r) => r.status === "rejected").length, removed: gone.length });
}
