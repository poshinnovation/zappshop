"use client";

/**
 * Customer display link between Quick Bill and /dashboard/display.
 * Same device: BroadcastChannel. Another device (tablet facing the customer):
 * a private Supabase realtime channel "display:<store id>" that only people
 * of the shop can join (policies in supabase/016_pos_more.sql).
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { IS_DEMO } from "./config";
import { supabase } from "./supabase";

type Listener = (msg: unknown) => void;

export function openDisplayLink(storeId: string, onMessage?: Listener) {
  const local = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(`zappshop-display-${storeId}`);
  if (local && onMessage) local.onmessage = (e) => onMessage(e.data);
  let remote: RealtimeChannel | null = null;
  let ready = false;
  if (!IS_DEMO) {
    try {
      remote = supabase().channel(`display:${storeId}`, { config: { private: true, broadcast: { self: false } } });
      if (onMessage) remote.on("broadcast", { event: "bill" }, (p) => onMessage(p.payload));
      remote.subscribe((status) => { ready = status === "SUBSCRIBED"; });
    } catch {
      remote = null;
    }
  }
  let closed = false;
  return {
    send(msg: unknown) {
      if (closed) return;
      try {
        local?.postMessage(msg);
      } catch {
        /* channel already closed (page leaving) */
      }
      if (remote && ready) remote.send({ type: "broadcast", event: "bill", payload: msg }).catch(() => {});
    },
    close() {
      if (closed) return;
      closed = true;
      local?.close();
      if (remote) supabase().removeChannel(remote);
    },
  };
}
