"use client";

import { Bell, BellOff, BellRing } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui";
import { listOrders } from "@/lib/api";
import { useLive } from "@/lib/hooks";
import { onSoundState, playSound, soundReady, unlockSound } from "@/lib/sound";
import type { Store } from "@/lib/types";
import { cn, inr, spotFor } from "@/lib/utils";

const MUTE_KEY = "zappshop-sound-muted";

/**
 * Lives in the dashboard top bar on every page: rings + shows a toast for each
 * new order, flashes the browser tab, and shows a system notification when the
 * tab is in the background. Realtime updates, with a 15s check as a safety net.
 */
export function OrderAlerts({ store }: { store: Store }) {
  const seen = useRef<Set<string> | null>(null);
  const asked = useRef<Set<string>>(new Set());
  const claims = useRef<Set<string>>(new Set());
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);

  useEffect(() => {
    const m = localStorage.getItem(MUTE_KEY) === "1";
    mutedRef.current = m;
    // Read saved preference + current audio state once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMuted(m);
    setReady(soundReady());
    return onSoundState(() => setReady(soundReady()));
  }, []);

  async function check() {
    let orders;
    try {
      orders = await listOrders(store.id);
    } catch {
      return;
    }
    const fresh = orders.filter((o) => o.status === "new");
    if (seen.current === null) {
      seen.current = new Set(orders.map((o) => o.id)); // first load: don't ring for old orders
      orders.filter((o) => o.payment_status === "claimed").forEach((o) => claims.current.add(o.id));
      orders.filter((o) => o.bill_requested_at).forEach((o) => asked.current.add(o.id));
      return;
    }
    // Customer tapped "We're done, get the bill"
    const newAsks = orders.filter((o) => o.bill_requested_at && o.payment_status !== "paid" && !asked.current.has(o.id));
    newAsks.forEach((o) => asked.current.add(o.id));
    if (newAsks.length) {
      if (!mutedRef.current) playSound("ready");
      const o = newAsks[0];
      const where = o.table_label ? `${spotFor(store.business_type).Noun} ${o.table_label}` : `Order #${o.number}`;
      toast.success(`${where} asked for the bill. Open Live orders → Bills to collect`);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") new Notification(`${where} asked for the bill`, { tag: `bill-${o.id}` });
    }
    // Customer tapped "I've paid" on their phone
    const newClaims = orders.filter((o) => o.payment_status === "claimed" && !claims.current.has(o.id));
    newClaims.forEach((o) => claims.current.add(o.id));
    if (newClaims.length) {
      if (!mutedRef.current) playSound("ready");
      const o = newClaims[0];
      const sum = newClaims.reduce((s, x) => s + x.total, 0);
      toast.success(`${o.table_label ? `${spotFor(store.business_type).Noun} ${o.table_label}` : `Order #${o.number}`} says paid ${inr(sum)} by UPI. Check & confirm in Live orders`);
    }
    const added = fresh.filter((o) => !seen.current!.has(o.id));
    orders.forEach((o) => seen.current!.add(o.id));
    if (!added.length) return;
    if (!mutedRef.current) playSound("order");
    const noun = spotFor(store.business_type).Noun;
    added.forEach((o) => {
      const where = o.table_label ? `${noun} ${o.table_label}` : "Counter";
      toast.success(`New order #${o.number} · ${where} · ${inr(o.total)}`);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        new Notification(`New order #${o.number} · ${where}`, { body: o.lines.map((l) => `${l.qty}× ${l.name}`).join(", "), tag: o.id });
      }
    });
    if (document.hidden) flashTitle(added.length);
  }

  useLive(store.id, check);
  useEffect(() => {
    check();
    const t = setInterval(check, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id]);

  async function toggle() {
    if (!ready) {
      await unlockSound();
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
      mutedRef.current = false;
      setMuted(false);
      localStorage.removeItem(MUTE_KEY);
      playSound("order");
      return;
    }
    const m = !muted;
    mutedRef.current = m;
    setMuted(m);
    if (m) localStorage.setItem(MUTE_KEY, "1");
    else {
      localStorage.removeItem(MUTE_KEY);
      playSound("order");
    }
  }

  const off = !ready || muted;
  return (
    <button
      onClick={toggle}
      title={!ready ? "Tap to turn on order sound" : muted ? "Order sound is off" : "Order sound is on"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition",
        !ready ? "animate-pulse bg-amber-50 text-amber-700 ring-amber-300" : muted ? "bg-mist text-ink/50 ring-ink/10" : "bg-emerald-50 text-emerald-700 ring-emerald-200",
      )}
    >
      {!ready ? <BellRing className="size-3.5" /> : muted ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
      <span className="hidden sm:inline">{!ready ? "Turn on order sound" : off ? "Sound off" : "Sound on"}</span>
    </button>
  );
}

let flashing: ReturnType<typeof setInterval> | null = null;
function flashTitle(n: number) {
  if (flashing) return;
  const original = document.title;
  let on = false;
  flashing = setInterval(() => {
    on = !on;
    document.title = on ? `🔔 ${n} new order${n > 1 ? "s" : ""}!` : original;
  }, 1000);
  const stop = () => {
    if (flashing) clearInterval(flashing);
    flashing = null;
    document.title = original;
    document.removeEventListener("visibilitychange", stop);
  };
  document.addEventListener("visibilitychange", stop);
}
