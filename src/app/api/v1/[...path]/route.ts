import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

/**
 * Public REST API for a shop (accounting tools, own apps, Zapier…).
 * Authorization: Bearer <API key from Settings → API & webhooks>.
 * The key is checked in the database (api_call, supabase/015): only its own shop is visible.
 *
 *   GET  /api/v1/store | /menu | /customers
 *   GET  /api/v1/orders?from=&to=     GET /api/v1/invoices?from=&to=
 *   POST /api/v1/orders               new order from Swiggy / Zomato middleware or your own app:
 *        {"source":"Swiggy","external_id":"SW123","type":"delivery","customer_name":"","customer_phone":"",
 *         "address":"","note":"","lines":[{"item_id":"<uuid>" | "code":"PZ1" | "name":"Pizza","qty":1,"price":299}]}
 *   POST /api/v1/orders/<id>/status   {"status":"ready"}
 *   POST /api/v1/items/<id>           {"available":false,"price":120}
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" } });

const UUID = /^[0-9a-f-]{36}$/i;

async function call(req: Request, action: string, args: Record<string, unknown>) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return json({ error: "API is not available in demo mode" }, 503);
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!key) return json({ error: "Missing API key. Send: Authorization: Bearer <key>" }, 401);
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("api_call", { p_key: key, p_action: action, p_args: args });
  if (error) {
    const msg = error.message || "Request failed";
    const status = /invalid api key/i.test(msg) ? 401 : /not found/i.test(msg) ? 404 : /could not find|schema cache/i.test(msg) ? 503 : 400;
    return json({ error: status === 503 ? "The shop's database needs the 015 update" : msg }, status);
  }
  return json({ data });
}

function range(url: URL) {
  const args: Record<string, string> = {};
  for (const k of ["from", "to"]) {
    const v = url.searchParams.get(k);
    if (v && !isNaN(Date.parse(v))) args[k] = new Date(v).toISOString();
  }
  return args;
}

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const [what, ...rest] = path;
  if (rest.length || !["store", "menu", "orders", "invoices", "customers"].includes(what)) return json({ error: "Not found" }, 404);
  return call(req, what, what === "orders" || what === "invoices" ? range(new URL(req.url)) : {});
}

export async function POST(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Send a JSON body" }, 400);
  }
  if (path[0] === "orders" && path.length === 1) {
    if (!Array.isArray(body.lines)) return json({ error: "lines must be an array" }, 400);
    return call(req, "create_order", body);
  }
  if (path[0] === "orders" && UUID.test(path[1] ?? "") && path[2] === "status" && path.length === 3) {
    return call(req, "set_order_status", { id: path[1], status: String(body.status ?? "") });
  }
  if (path[0] === "items" && UUID.test(path[1] ?? "") && path.length === 2) {
    const args: Record<string, unknown> = { id: path[1] };
    if (typeof body.available === "boolean") args.available = body.available;
    if (body.price !== undefined) {
      const p = Number(body.price);
      if (!(p >= 0)) return json({ error: "price must be a number" }, 400);
      args.price = p;
    }
    return call(req, "set_item", args);
  }
  return json({ error: "Not found" }, 404);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization, content-type" } });
}
