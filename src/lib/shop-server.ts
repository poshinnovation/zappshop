/**
 * Server-only helpers for each shop's own Razorpay and WhatsApp Business keys.
 * Never import this from a page. Needs ZAPPSHOP_PAYMENT_SECRET (see 004_plan_payments.sql):
 * the database only hands out a shop's keys to calls signed with it (016_pos_more.sql).
 */
import { createHmac } from "node:crypto";
import { serverClient } from "./billing-server";

const SECRET = process.env.ZAPPSHOP_PAYMENT_SECRET ?? "";

export const serverReady = () => !!SECRET;
export const serverTag = (storeId: string) => createHmac("sha256", SECRET).update(`server|${storeId}`).digest("hex");
/** For jobs over all shops (daily summary). */
export const serverTagAll = () => createHmac("sha256", SECRET).update("server|all").digest("hex");

export type ShopKeysServer = {
  rzp_key_id?: string;
  rzp_key_secret?: string;
  rzp_webhook_secret?: string;
  wa_phone_id?: string;
  wa_token?: string;
  wa_template?: string;
  wa_lang?: string;
  store_name?: string;
};

export async function shopKeys(storeId: string): Promise<ShopKeysServer> {
  const { data, error } = await serverClient().rpc("shop_secrets_server", { p_store: storeId, p_tag: serverTag(storeId) });
  if (error) throw new Error(/could not find|schema cache/i.test(error.message) ? "Run supabase/016_pos_more.sql in Supabase first." : error.message);
  return (data ?? {}) as ShopKeysServer;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
