"use client";

import { motion } from "framer-motion";
import { Check, ChefHat, CheckCheck, PartyPopper, Receipt, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { trackOrders } from "@/lib/api";
import { playSound } from "@/lib/sound";
import type { OrderStatus, Store, TrackedOrder } from "@/lib/types";
import { cn, inr, spotFor } from "@/lib/utils";

type Saved = { id: string; number: number; at: number };
const DAY = 24 * 3600_000;
const keyFor = (storeId: string) => `zappshop-my-orders-${storeId}`;
const DONE: OrderStatus[] = ["served", "cancelled"];

function readSaved(storeId: string): Saved[] {
  try {
    const list = JSON.parse(localStorage.getItem(keyFor(storeId)) || "[]") as Saved[];
    return list.filter((s) => Date.now() - s.at < DAY);
  } catch {
    return [];
  }
}
function writeSaved(storeId: string, list: Saved[]) {
  if (list.length) localStorage.setItem(keyFor(storeId), JSON.stringify(list));
  else localStorage.removeItem(keyFor(storeId));
}

/**
 * Remembers the orders placed from this phone and keeps their status live.
 * When every order is served (or cancelled) the visit is complete: the saved
 * list is wiped so the next guest at this table starts fresh.
 */
export function useOrderTracker(store: Store, opts: { demo?: boolean; disabled?: boolean }) {
  const { demo = false, disabled = false } = opts;
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [readyAlert, setReadyAlert] = useState<number | null>(null);
  const prev = useRef<Record<string, OrderStatus>>({});
  const demoTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // React to status changes: chime when an order becomes ready; wipe the saved
  // list once the whole visit is complete.
  useEffect(() => {
    let becameReady: number | null = null;
    orders.forEach((o) => {
      const before = prev.current[o.id];
      if (before && before !== o.status && o.status === "ready") becameReady = o.number;
      prev.current[o.id] = o.status;
    });
    if (becameReady !== null) {
      playSound("ready");
      // Show the "ready" banner in response to the status change.
      setReadyAlert(becameReady);
    }
    if (!demo && orders.length && orders.every((o) => DONE.includes(o.status))) writeSaved(store.id, []);
  }, [orders, demo, store.id]);

  const refresh = useCallback(async () => {
    if (demo || disabled) return;
    const saved = readSaved(store.id);
    if (!saved.length) return;
    try {
      const list = await trackOrders(saved.map((s) => s.id));
      // Orders the shop deleted (or too old) drop off the saved list
      writeSaved(store.id, saved.filter((s) => list.some((o) => o.id === s.id)));
      setOrders(list.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    } catch {
      /* offline for a moment: try again on the next tick */
    }
  }, [store.id, demo, disabled]);

  useEffect(() => {
    if (demo || disabled) return;
    // First check; state is set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), 5000);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, demo, disabled]);

  useEffect(() => () => demoTimers.current.forEach(clearTimeout), []);

  /** Call right after an order is placed. A finished earlier visit is replaced. */
  const add = useCallback(
    (o: TrackedOrder) => {
      prev.current[o.id] = o.status;
      setOrders((list) => (list.every((x) => DONE.includes(x.status)) ? [o] : [o, ...list]));
      if (demo) {
        // Sample store: walk the order through the kitchen so visitors see tracking work.
        (["preparing", "ready", "served"] as OrderStatus[]).forEach((status, i) => {
          demoTimers.current.push(setTimeout(() => setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, status } : x))), (i + 1) * 5000));
        });
        return;
      }
      writeSaved(store.id, [{ id: o.id, number: o.number, at: Date.now() }, ...readSaved(store.id)]);
    },
    [demo, store.id],
  );

  /** Clear finished orders from the screen (after the guest has seen "All done"). */
  const clearDone = useCallback(() => setOrders((list) => (list.every((x) => DONE.includes(x.status)) ? [] : list)), []);

  const active = orders.filter((o) => !DONE.includes(o.status));
  const allDone = orders.length > 0 && active.length === 0;
  return { orders, active, allDone, add, clearDone, readyAlert, dismissReady: () => setReadyAlert(null) };
}

const STEPS: { id: OrderStatus; label: string; icon: typeof Check }[] = [
  { id: "new", label: "Received", icon: Receipt },
  { id: "preparing", label: "Preparing", icon: ChefHat },
  { id: "ready", label: "Ready", icon: CheckCheck },
  { id: "served", label: "Served", icon: Check },
];
const STATUS_TEXT: Record<OrderStatus, string> = {
  new: "Sent to the kitchen. Waiting to be accepted…",
  preparing: "The kitchen is preparing your order 👨‍🍳",
  ready: "Your order is ready! 🎉",
  served: "Served. Enjoy!",
  cancelled: "This order was cancelled by the shop.",
};

type Theme = { surface: string; bg: string; text: string; muted: string; border: string };

export function TrackerList({ store, orders, allDone, theme: t, primary, accent }: { store: Store; orders: TrackedOrder[]; allDone: boolean; theme: Theme; primary: string; accent: string }) {
  const gradient = `linear-gradient(120deg, ${primary}, ${accent})`;
  const noun = spotFor(store.business_type).Noun;
  const billed = orders.filter((o) => o.status !== "cancelled");
  const grand = billed.reduce((s, o) => s + o.total, 0);

  return (
    <div data-testid="order-tracker">
      {allDone && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mb-4 rounded-2xl p-5 text-center text-white" style={{ background: gradient }}>
          <PartyPopper className="mx-auto size-10" />
          <p className="mt-2 text-lg font-bold">All done. Thank you for visiting!</p>
          <p className="text-sm text-white/85">Your {noun.toLowerCase()} is complete. This list will clear when you close it.</p>
        </motion.div>
      )}
      <div className="space-y-3">
        {orders.map((o) => {
          const idx = STEPS.findIndex((s) => s.id === o.status);
          const cancelled = o.status === "cancelled";
          return (
            <div key={o.id} className="rounded-2xl p-4" style={{ background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-bold">Order #{o.number}</p>
                  <p className="text-xs" style={{ color: t.muted }}>
                    {o.table_label ? `${noun} ${o.table_label} · ` : ""}
                    {new Date(o.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
                <span className="text-lg font-bold" style={{ color: accent }}>{inr(o.total)}</span>
              </div>

              {cancelled ? (
                <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-red-500"><XCircle className="size-4" /> {STATUS_TEXT.cancelled}</p>
              ) : (
                <>
                  <div className="mt-4 flex items-center" aria-label={`Status: ${o.status}`}>
                    {STEPS.map((s, i) => {
                      const done = i <= idx;
                      const current = i === idx;
                      return (
                        <div key={s.id} className={cn("flex items-center", i < STEPS.length - 1 && "flex-1")}>
                          <div className="flex flex-col items-center">
                            <motion.span
                              animate={current && o.status !== "served" ? { scale: [1, 1.15, 1] } : { scale: 1 }}
                              transition={{ repeat: current ? Infinity : 0, duration: 1.4 }}
                              className="grid size-8 place-items-center rounded-full text-white"
                              style={{ background: done ? gradient : t.border, color: done ? "#fff" : t.muted }}
                            >
                              <s.icon className="size-4" />
                            </motion.span>
                            <span className="mt-1 text-[10px] font-semibold" style={{ color: done ? t.text : t.muted }}>{s.label}</span>
                          </div>
                          {i < STEPS.length - 1 && <div className="mx-1 mb-4 h-1 flex-1 rounded-full" style={{ background: i < idx ? gradient : t.border }} />}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-sm font-semibold" data-testid={`status-${o.number}`}>{STATUS_TEXT[o.status]}</p>
                </>
              )}

              <ul className="mt-3 space-y-1 border-t pt-3 text-sm" style={{ borderColor: t.border }}>
                {o.lines.map((l, i) => (
                  <li key={i} className="flex justify-between">
                    <span><b>{l.qty}×</b> {l.name}</span>
                    <span style={{ color: t.muted }}>{inr(l.price * l.qty)}</span>
                  </li>
                ))}
                {o.tax > 0 && (
                  <li className="flex justify-between text-xs" style={{ color: t.muted }}>
                    <span>Tax</span>
                    <span>{inr(o.tax)}</span>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      {billed.length > 1 && (
        <div className="mt-4 flex justify-between rounded-2xl px-4 py-3 text-lg font-bold" style={{ background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }}>
          <span>Total of your orders</span>
          <span>{inr(grand)}</span>
        </div>
      )}
    </div>
  );
}
