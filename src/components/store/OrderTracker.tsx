"use client";

import { motion } from "framer-motion";
import { BadgeCheck, BellRing, Check, ChefHat, CheckCheck, Loader2, PartyPopper, Plus, Receipt, Smartphone, Wallet, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { QrImage } from "@/components/QR";
import { claimPaid, requestBill, trackOrders } from "@/lib/api";
import { playSound } from "@/lib/sound";
import type { OrderStatus, Store, TrackedOrder } from "@/lib/types";
import { cn, inr, spotFor, upiLink } from "@/lib/utils";

type Saved = { id: string; number: number; at: number };
const DAY = 24 * 3600_000;
const keyFor = (storeId: string) => `zappshop-my-orders-${storeId}`;
/** An order is finished once it is cancelled, or served AND paid (or the guest said they paid). */
// Finished = cancelled, or the SHOP confirmed payment (a customer's "I've paid" alone keeps
// tracking going until the shop confirms) and the food was served or the bill asked for.
const isDone = (o: TrackedOrder) => o.status === "cancelled" || ((o.status === "served" || !!o.bill_requested_at) && o.payment_status === "paid");
const owes = (o: TrackedOrder) => o.status !== "cancelled" && o.payment_status === "unpaid";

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
    if (!demo && orders.length && orders.every(isDone)) writeSaved(store.id, []);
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
      setOrders((list) => (list.every(isDone) ? [o] : [o, ...list]));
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
  const clearDone = useCallback(() => setOrders((list) => (list.every(isDone) ? [] : list)), []);

  /** Guest taps "I've paid" (UPI). The shop confirms it on its side. */
  const claim = useCallback(async () => {
    const ids = orders.filter(owes).map((o) => o.id);
    if (!ids.length) return;
    if (demo) {
      setOrders((list) => list.map((o) => (ids.includes(o.id) ? { ...o, payment_status: "claimed" } : o)));
      return;
    }
    await claimPaid(ids);
    await refresh();
  }, [orders, demo, refresh]);

  /** Guest taps "We're done, get the bill". Staff see it on their screen. */
  const askBill = useCallback(async () => {
    const ids = orders.filter(owes).map((o) => o.id);
    if (!ids.length) return;
    if (demo) {
      setOrders((list) => list.map((o) => (ids.includes(o.id) ? { ...o, bill_requested_at: new Date().toISOString() } : o)));
      return;
    }
    await requestBill(ids);
    await refresh();
  }, [orders, demo, refresh]);

  const active = orders.filter((o) => !isDone(o));
  const allDone = orders.length > 0 && active.length === 0;
  const due = orders.filter(owes).reduce((s, o) => s + o.total, 0);
  return { orders, active, allDone, due, claim, askBill, add, clearDone, readyAlert, dismissReady: () => setReadyAlert(null) };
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

export function TrackerList({ store, orders, allDone, due, onClaim, onAskBill, onOrderMore, theme: t, primary, accent }: { store: Store; orders: TrackedOrder[]; allDone: boolean; due: number; onClaim: () => Promise<void>; onAskBill?: () => Promise<void>; onOrderMore?: () => void; theme: Theme; primary: string; accent: string }) {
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
      {due > 0 && (
        <PayBox
          store={store}
          due={due}
          served={orders.some((o) => owes(o) && o.status === "served")}
          requested={orders.some((o) => owes(o) && !!o.bill_requested_at)}
          onClaim={onClaim}
          onAskBill={onAskBill}
          onOrderMore={onOrderMore}
          theme={t}
          gradient={gradient}
        />
      )}
      {orders.some((o) => o.payment_status === "claimed" && o.status !== "cancelled") && due === 0 && (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600" data-testid="paid-note">
          <BadgeCheck className="size-5" /> Payment sent. Thank you! The shop will confirm it.
        </p>
      )}
      {billed.length > 1 && (
        <div className="mt-4 flex justify-between rounded-2xl px-4 py-3 text-lg font-bold" style={{ background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }}>
          <span>Total of your orders</span>
          <span>{inr(grand)}</span>
        </div>
      )}
    </div>
  );
}

function PayBox({
  store,
  due,
  served,
  requested,
  onClaim,
  onAskBill,
  onOrderMore,
  theme: t,
  gradient,
}: {
  store: Store;
  due: number;
  served: boolean;
  requested: boolean;
  onClaim: () => Promise<void>;
  onAskBill?: () => Promise<void>;
  onOrderMore?: () => void;
  theme: Theme;
  gradient: string;
}) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState("");
  const qr = store.design.upiQr;
  const counterOnly = store.design.payMode === "counter";
  const link = !counterOnly && store.upi_id ? upiLink(store.upi_id, store.name, due, `${store.name} bill`) : "";
  const canUpi = !counterOnly && (!!link || !!qr);

  async function ask() {
    setAsking(true);
    setErr("");
    try {
      await onAskBill?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Please try again");
    } finally {
      setAsking(false);
    }
  }

  async function claim() {
    if (!confirm(`Confirm you have paid ${inr(due)} to ${store.name} by UPI?`)) return;
    setBusy(true);
    setErr("");
    try {
      await onClaim();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Please try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl p-4" style={{ background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }} data-testid="pay-box">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-bold"><Wallet className="size-5" /> {requested || served ? "Your bill" : "Running bill"}</p>
        <p className="text-2xl font-bold" data-testid="amount-due">{inr(due)}</p>
      </div>
      {onAskBill && !requested && (
        <>
          <button
            onClick={ask}
            disabled={asking}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 font-bold text-white shadow-md disabled:opacity-60"
            style={{ background: gradient }}
            data-testid="ask-bill"
          >
            {asking ? <Loader2 className="size-4 animate-spin" /> : <Receipt className="size-4" />} We’re done, get the bill
          </button>
          {onOrderMore && (
            <button onClick={onOrderMore} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold" style={{ color: t.text, boxShadow: `inset 0 0 0 1.5px ${t.border}` }} data-testid="order-more">
              <Plus className="size-4" /> Order more (same bill)
            </button>
          )}
        </>
      )}
      {requested && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm font-semibold text-amber-600" data-testid="bill-requested">
          <BellRing className="size-4" /> Bill requested. {counterOnly || !canUpi ? "Staff will bring it to you, or pay at the counter." : "Pay below or ask staff for cash."}
        </p>
      )}
      {canUpi && (requested || served || !onAskBill) ? (
        <>
          <div className="mx-auto mt-4 w-44 rounded-2xl bg-white p-2">
            {link ? (
              <QrImage text={link} className="aspect-square w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="UPI QR code" className="aspect-square w-full object-contain" />
            )}
          </div>
          <p className="mt-2 text-center text-xs" style={{ color: t.muted }}>
            {link ? `Scan with any UPI app, or tap below · ${store.upi_id}` : `Scan and enter ${inr(due)}`}
          </p>
          {link && (
            <a href={link} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 font-bold text-white" style={{ background: gradient }}>
              <Smartphone className="size-4" /> Pay {inr(due)} with UPI app
            </a>
          )}
          <button
            onClick={claim}
            disabled={busy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold disabled:opacity-60"
            style={{ color: t.text, boxShadow: `inset 0 0 0 1.5px ${t.border}` }}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />} I’ve paid
          </button>
          {err && <p className="mt-2 text-center text-xs text-red-500">{err}</p>}
          <p className="mt-3 text-center text-xs" style={{ color: t.muted }}>Paying cash? Pay at the counter and staff will mark it paid.</p>
        </>
      ) : requested || served || !onAskBill ? (
        <p className="mt-2 text-sm" style={{ color: t.muted }}>Please pay at the counter. Staff will mark your bill as paid.</p>
      ) : (
        <p className="mt-2 text-xs" style={{ color: t.muted }}>Want something else? Order more from the menu: it’s added to the same bill.</p>
      )}
    </div>
  );
}
