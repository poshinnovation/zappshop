"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, ChefHat, CheckCheck, Download, Flame, Loader2, LogOut, Share, SquarePlus, Wallet, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { TableBills, openBills } from "@/components/TableBills";
import { Logo, Spinner } from "@/components/ui";
import { getKitchenSession, getPublicStore, kitchenLogin, kitchenLogout, kitchenOrders, kitchenSetStatus, saveKitchenPushSub, settleOrders, subscribe } from "@/lib/api";
import { getPushSub, pushSupported } from "@/lib/push";
import { IS_DEMO } from "@/lib/config";
import { onSoundState, playSound, soundReady, unlockSound } from "@/lib/sound";
import type { KitchenSession, Order, OrderStatus, PaymentMode, Store } from "@/lib/types";
import { cn, inr, spotFor, timeAgo } from "@/lib/utils";

const COLS: { id: OrderStatus; title: string; icon: typeof Flame; next: OrderStatus; action: string; tone: string }[] = [
  { id: "new", title: "New", icon: Flame, next: "preparing", action: "Start cooking", tone: "from-zpink to-zpurple" },
  { id: "preparing", title: "Cooking", icon: ChefHat, next: "ready", action: "Mark ready", tone: "from-amber-400 to-orange-500" },
  { id: "ready", title: "Ready to serve", icon: CheckCheck, next: "served", action: "Served", tone: "from-emerald-400 to-teal-500" },
];
const REMIND_MS = 20000;

function Login({ onIn }: { onIn: (k: KitchenSession) => void }) {
  const q = useSearchParams();
  const [store, setStore] = useState(q.get("store") ?? "");
  const [code, setCode] = useState(q.get("code") ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(q.get("reason") ?? "");
  const tried = useRef(false);

  const go = useCallback(
    async (s: string, c: string) => {
      setBusy(true);
      setErr("");
      try {
        const k = await kitchenLogin(s, c);
        history.replaceState(null, "", "/kitchen"); // keep the code out of the address bar
        onIn(k);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not log in");
        setBusy(false);
      }
    },
    [onIn],
  );

  useEffect(() => {
    const s = q.get("store"), c = q.get("code");
    if (s && c && !tried.current) {
      tried.current = true;
      go(s, c);
    }
  }, [q, go]);

  return (
    <main className="grid min-h-screen place-items-center bg-night p-6 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(147,51,234,.35),transparent_60%)]" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(store, code);
        }}
        className="glass-dark relative w-full max-w-sm rounded-3xl p-8"
      >
        <Logo light />
        <div className="mt-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-brand"><ChefHat className="size-6" /></span>
          <div>
            <h1 className="font-display text-2xl font-bold">Kitchen login</h1>
            <p className="text-sm text-white/55">For cooks and staff</p>
          </div>
        </div>
        <label className="mt-6 block text-xs font-semibold uppercase tracking-wider text-white/50">Store link</label>
        <input required value={store} onChange={(e) => setStore(e.target.value)} placeholder="e.g. chai-co" autoCapitalize="none" className="mt-1.5 w-full rounded-xl bg-white/10 px-4 py-3 outline-none ring-1 ring-white/10 focus:ring-zpurple-mid" />
        <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-white/50">Kitchen code</label>
        <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" autoCapitalize="characters" className="mt-1.5 w-full rounded-xl bg-white/10 px-4 py-3 font-mono text-lg tracking-[0.2em] outline-none ring-1 ring-white/10 focus:ring-zpurple-mid" />
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
        <button disabled={busy} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3.5 font-bold shadow-lg shadow-zpurple/40 disabled:opacity-60">
          {busy && <Loader2 className="size-4 animate-spin" />} Open kitchen screen
        </button>
        <p className="mt-5 text-center text-xs text-white/45">The store owner finds the code in Dashboard → Kitchen &amp; staff.</p>
      </form>
    </main>
  );
}

/** Phone/computer pop-up alert while the kitchen screen is in the background. */
function notify(title: string, body: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted" || !document.hidden) return;
  navigator.serviceWorker?.getRegistration("/kitchen").then((reg) => {
    if (reg) reg.showNotification(title, { body, tag, icon: "/apple-icon", badge: "/icon" });
    else new Notification(title, { body, tag, icon: "/apple-icon" });
  }).catch(() => {});
}

function Board({ k, onOut }: { k: KitchenSession; onOut: (reason?: string) => void }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, tick] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const asked = useRef<Set<string> | null>(null);
  const mutedRef = useRef(false);
  const ordersRef = useRef<Order[]>([]);
  const noun = spotFor(k.business_type).Noun;
  const [shop, setShop] = useState<Store | null>(null);
  // Phone: which list is showing (New / Cooking / Ready / Bills)
  const [tab, setTab] = useState<string>("new");
  // "Close the kitchen?" question: leave (Back / close) or log out
  const [askClose, setAskClose] = useState<null | "leave" | "logout">(null);
  const leaving = useRef(false);
  const router = useRouter();
  // Install as an app (Android/Chrome gives us a prompt; iPhone uses Share → Add to Home Screen)
  const [installEvt, setInstallEvt] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [standalone, setStandalone] = useState(false);
  // iPhone/iPad: Apple has no install button, so we show the Share → Add to Home Screen steps.
  const [ios, setIos] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const [pushOn, setPushOn] = useState(false);

  useEffect(() => {
    getPublicStore(k.slug).then((p) => setShop(p?.store ?? null)).catch(() => {});
  }, [k.slug]);

  const load = useCallback(async () => {
    try {
      const list = await kitchenOrders(k);
      ordersRef.current = list;
      if (seen.current === null) seen.current = new Set(list.map((o) => o.id));
      else {
        const added = list.filter((o) => o.status === "new" && !seen.current!.has(o.id));
        list.forEach((o) => seen.current!.add(o.id));
        if (added.length && !mutedRef.current) playSound("order");
        if (added.length) {
          setTab("new");
          const o = added[0];
          notify(`New order #${o.number} · ${o.table_label ? `${noun} ${o.table_label}` : "Counter"}`, o.lines.map((l) => `${l.qty}× ${l.name}`).join(", "), `order-${o.id}`);
        }
      }
      const asks = list.filter((o) => o.bill_requested_at && o.payment_status !== "paid");
      if (asked.current === null) asked.current = new Set(asks.map((o) => o.id));
      else if (asks.some((o) => !asked.current!.has(o.id))) {
        const o = asks.find((x) => !asked.current!.has(x.id))!;
        asks.forEach((x) => asked.current!.add(x.id));
        if (!mutedRef.current) playSound("ready");
        notify(`${o.table_label ? `${noun} ${o.table_label}` : `Order #${o.number}`} asked for the bill`, "Open Bills to collect payment.", `bill-${o.id}`);
      }
      setOrders(list);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/code|log in/i.test(msg)) onOut(msg);
    }
  }, [k, onOut, noun]);

  async function settle(ids: string[], mode: PaymentMode) {
    try {
      await settleOrders(k.storeId, ids, mode, k);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Could not mark paid");
    } finally {
      load();
    }
  }

  useEffect(() => {
    // First fetch + polling; state is set when each request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const poll = setInterval(load, IS_DEMO ? 2000 : 4000);
    const unsub = IS_DEMO ? subscribe(k.storeId, load) : () => {};
    // Keep ringing while orders wait in "New", so nothing is missed.
    const remind = setInterval(() => {
      tick((n) => n + 1);
      if (!mutedRef.current && ordersRef.current.some((o) => o.status === "new")) playSound("order");
    }, REMIND_MS);
    return () => {
      clearInterval(poll);
      clearInterval(remind);
      unsub();
    };
  }, [k, load]);

  // Keep the kitchen open: ask before Back / closing the tab, and set up "Install app".
  useEffect(() => {
    // Closing the tab or browser: the browser shows its own "Leave site?" question.
    const onUnload = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    // Back button (phones): stay on the screen and ask first.
    history.pushState({ kitchen: true }, "");
    const onBack = () => {
      if (leaving.current) return;
      history.pushState({ kitchen: true }, "");
      setAskClose("leave");
    };
    window.addEventListener("popstate", onBack);
    // Install as an app
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    // Running as the installed app?
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    navigator.serviceWorker?.register("/kitchen-sw.js", { scope: "/kitchen" }).catch(() => {});
    // Already allowed before: make sure this device is still saved for alerts.
    if (pushSupported() && Notification.permission === "granted") {
      setPushOn(true);
      getPushSub("/kitchen", false).then((s) => s && saveKitchenPushSub(k, s)).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, [k]);

  function closeKitchen(mode: "leave" | "logout") {
    leaving.current = true;
    setAskClose(null);
    if (mode === "logout") onOut();
    else router.push("/");
  }

  // Sound state + keep the screen awake
  useEffect(() => {
    // Read the current audio state once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(soundReady());
    const off = onSoundState(() => setReady(soundReady()));
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try {
        lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null;
      } catch {
        /* not supported or not allowed — fine */
      }
    };
    wake();
    const onVis = () => document.visibilityState === "visible" && wake();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVis);
      lock?.release().catch(() => {});
    };
  }, []);

  async function move(o: Order, status: OrderStatus) {
    if (status === "cancelled" && !confirm(`Cancel order #${o.number}?`)) return;
    setBusy(o.id);
    setOrders((list) => (list ?? []).map((x) => (x.id === o.id ? { ...x, status } : x)));
    try {
      await kitchenSetStatus(k, o, status);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Could not update");
    } finally {
      setBusy(null);
      load();
    }
  }

  function toggleSound() {
    if (!ready) {
      unlockSound().then(() => playSound("order"));
      return;
    }
    mutedRef.current = !muted;
    setMuted(!muted);
  }

  const servedToday = (orders ?? []).filter((o) => o.status === "served").length;
  const newCount = (orders ?? []).filter((o) => o.status === "new").length;

  return (
    <main className="min-h-screen bg-night text-white">
      {!ready && !started && (
        <button
          onClick={() => {
            setStarted(true);
            unlockSound().then(() => playSound("order"));
            // Push alerts: reach this device even when the app is closed (iPhone: installed app only).
            getPushSub("/kitchen").then((s) => s && saveKitchenPushSub(k, s)).then(() => setPushOn(pushSupported() && Notification.permission === "granted")).catch(() => {});
          }}
          className="fixed inset-0 z-50 grid place-items-center bg-night/95 p-6 text-center backdrop-blur"
        >
          <span>
            <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} className="neon-box mx-auto grid size-24 place-items-center rounded-full bg-brand">
              <Bell className="size-11" />
            </motion.span>
            <span className="mt-6 block font-display text-3xl font-bold">Tap to start the kitchen screen</span>
            <span className="mt-2 block text-white/60">This turns on the order bell and pop-up alerts. Keep this screen open.</span>
          </span>
        </button>
      )}

      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-night/85 px-4 py-3 backdrop-blur sm:px-6" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand"><ChefHat className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold sm:text-lg">{k.name}</p>
            <p className="flex items-center gap-1.5 text-xs text-white/55">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
              Live · {servedToday} served today{pushOn && " · alerts on"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={toggleSound} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold ring-1", !ready ? "animate-pulse bg-amber-400/15 text-amber-200 ring-amber-300/40" : muted ? "bg-white/5 text-white/50 ring-white/10" : "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30")}>
            {muted || !ready ? <BellOff className="size-4" /> : <Bell className="size-4" />} {!ready ? "Tap for sound" : muted ? "Sound off" : "Sound on"}
          </button>
          {!standalone && !installEvt && ios && (
            <button onClick={() => setIosHelp(true)} className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-bold" data-testid="install-ios">
              <Download className="size-4" /> <span className="hidden sm:inline">Install app</span>
            </button>
          )}
          {!standalone && installEvt && (
            <button onClick={() => installEvt.prompt().then(() => setInstallEvt(null))} className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-bold" data-testid="install-app">
              <Download className="size-4" /> <span className="hidden sm:inline">Install app</span>
            </button>
          )}
          <button onClick={() => setAskClose("logout")} title="Log out" className="rounded-full p-2 text-white/60 ring-1 ring-white/10 hover:bg-white/10" data-testid="kitchen-logout"><LogOut className="size-4" /></button>
        </div>
      </header>

      {newCount > 0 && <div className="animate-pulse bg-gradient-to-r from-zpurple-deep via-zpurple to-zpink py-2 text-center text-sm font-bold">🔔 {newCount} new order{newCount > 1 ? "s" : ""} waiting. Tap “Start cooking”.</div>}

      {orders === null ? (
        <Spinner className="min-h-[60vh]" />
      ) : (
        <div className="grid gap-4 p-3 pb-28 sm:p-6 lg:grid-cols-2 lg:pb-6 2xl:grid-cols-4">
          {COLS.map((col) => {
            const list = orders.filter((o) => o.status === col.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
            return (
              <section key={col.id} className={cn("rounded-3xl bg-white/[0.04] p-3 ring-1 ring-white/10", tab !== col.id && "hidden lg:block")}>
                <div className="mb-3 flex items-center justify-between px-2 pt-1">
                  <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                    <span className={cn("grid size-8 place-items-center rounded-xl bg-gradient-to-br", col.tone)}><col.icon className="size-4" /></span>
                    {col.title}
                  </h2>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-sm font-bold">{list.length}</span>
                </div>
                <div className="space-y-3">
                  <AnimatePresence mode="popLayout">
                    {list.map((o) => (
                      <motion.article
                        key={o.id}
                        layout
                        initial={{ opacity: 0, scale: 0.9, y: -10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        className={cn("rounded-2xl bg-night-2 p-4 ring-1", col.id === "new" ? "ring-zpurple-mid/60 shadow-lg shadow-zpurple/20" : "ring-white/10")}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-display text-2xl font-bold">#{o.number}{o.payment_status === "paid" && <span className="ml-2 rounded-full bg-emerald-400/15 px-2 py-0.5 align-middle text-xs font-bold text-emerald-300">Paid</span>}</p>
                            <p className="text-sm font-semibold text-zpurple-soft">{o.table_label ? `${noun} ${o.table_label}` : "Counter / takeaway"}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-white/45">{timeAgo(o.created_at)}</span>
                            <button onClick={() => move(o, "cancelled")} title="Cancel order" className="rounded-lg p-1 text-white/30 hover:bg-red-500/15 hover:text-red-300"><X className="size-4" /></button>
                          </div>
                        </div>
                        <ul className="mt-3 space-y-1.5">
                          {o.lines.map((l, i) => (
                            <li key={i} className="flex gap-2 text-lg leading-snug">
                              <b className="min-w-8 text-zpink">{l.qty}×</b> <span>{l.name}</span>
                            </li>
                          ))}
                        </ul>
                        {o.note && <p className="mt-3 rounded-xl bg-amber-400/15 px-3 py-2 text-sm font-semibold text-amber-200">📝 {o.note}</p>}
                        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                          <span className="text-sm text-white/50">{inr(o.total)}</span>
                          <button disabled={busy === o.id} onClick={() => move(o, col.next)} className={cn("rounded-xl bg-gradient-to-r px-5 py-2.5 text-sm font-bold shadow-lg disabled:opacity-60", col.tone)}>
                            {col.action}
                          </button>
                        </div>
                      </motion.article>
                    ))}
                  </AnimatePresence>
                  {list.length === 0 && <p className="py-10 text-center text-sm text-white/30">Nothing here</p>}
                </div>
              </section>
            );
          })}
          <section className={cn("rounded-3xl bg-white/[0.04] p-3 ring-1 ring-white/10", tab !== "bills" && "hidden lg:block")}>
            <div className="mb-3 flex items-center justify-between px-2 pt-1">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-zpurple to-zpurple-deep"><Wallet className="size-4" /></span>
                Bills to collect
              </h2>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-sm font-bold">{openBills(orders, noun).length}</span>
            </div>
            <TableBills dark orders={orders} store={shop} pay={{ name: k.name, upi_id: shop?.upi_id ?? "", upiQr: shop?.design.upiQr, business_type: k.business_type }} onSettle={settle} />
          </section>
        </div>
      )}

      {/* Phone: app-style bottom tabs */}
      {orders !== null && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-night/95 backdrop-blur-lg lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} data-testid="kitchen-tabs">
          <div className="grid grid-cols-4">
            {[
              ...COLS.map((c) => ({ id: c.id as string, label: c.id === "ready" ? "Ready" : c.title, icon: c.icon, n: orders.filter((o) => o.status === c.id).length })),
              { id: "bills", label: "Bills", icon: Wallet, n: openBills(orders, noun).length },
            ].map((x) => {
              const on = tab === x.id;
              const hot = x.id === "new" && x.n > 0;
              const asks = x.id === "bills" && orders.some((o) => o.bill_requested_at && o.payment_status !== "paid");
              return (
                <button key={x.id} onClick={() => setTab(x.id)} className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold", on ? "text-white" : "text-white/45")} data-testid={`ktab-${x.id}`}>
                  {on && <motion.span layoutId="ktab" className="absolute inset-x-4 top-0 h-[3px] rounded-b-full bg-gradient-to-r from-zpink to-zpurple" />}
                  <motion.span
                    animate={hot || asks ? { scale: [1, 1.15, 1] } : { scale: 1 }}
                    transition={{ repeat: hot || asks ? Infinity : 0, duration: 1.2 }}
                    className={cn("relative grid size-9 place-items-center rounded-xl", on ? "bg-white/10" : "")}
                  >
                    <x.icon className="size-5" />
                    {x.n > 0 && (
                      <span className={cn("absolute -right-1.5 -top-1 grid min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold leading-[18px]", hot || asks ? "bg-zpink text-white" : "bg-white/20")}>{x.n}</span>
                    )}
                  </motion.span>
                  {x.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* iPhone: how to add the kitchen to the Home Screen */}
      <AnimatePresence>
        {iosHelp && (
          <motion.div className="fixed inset-0 z-[60] grid place-items-end bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIosHelp(false)}>
            <motion.div initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-night-2 p-6 ring-1 ring-white/10" data-testid="ios-help">
              <p className="font-display text-xl font-bold">Install on iPhone</p>
              <p className="mt-1 text-sm text-white/60">Open this page in <b className="text-white">Safari</b>, then:</p>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex items-center gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/10"><Share className="size-4" /></span><span>Tap the <b>Share</b> button (square with an arrow) at the bottom of Safari.</span></li>
                <li className="flex items-center gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/10"><SquarePlus className="size-4" /></span><span>Scroll down and tap <b>Add to Home Screen</b>.</span></li>
                <li className="flex items-center gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand"><ChefHat className="size-4" /></span><span>Tap <b>Add</b>, then open <b>Kitchen</b> from your Home Screen.</span></li>
              </ol>
              <p className="mt-4 rounded-xl bg-white/5 p-3 text-xs text-white/60">Then open <b className="text-white">Kitchen</b> from the Home Screen, tap <b className="text-white">Tap to start</b> and choose <b className="text-white">Allow</b> for notifications. New orders and bill requests will then pop up with a sound even when the app is closed (iPhone with iOS 16.4 or newer).</p>
              <button onClick={() => setIosHelp(false)} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-zpink to-zpurple py-3 font-bold">Got it</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* "Close the kitchen?" */}
      <AnimatePresence>
        {askClose && (
          <motion.div className="fixed inset-0 z-[60] grid place-items-end bg-black/60 p-4 backdrop-blur-sm sm:place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ y: 40, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 40 }} className="w-full max-w-sm rounded-3xl bg-night-2 p-6 text-center ring-1 ring-white/10" data-testid="close-kitchen">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-400/15 text-amber-300"><BellOff className="size-7" /></span>
              <p className="mt-4 font-display text-xl font-bold">{askClose === "logout" ? "Log out of the kitchen?" : "Close the kitchen screen?"}</p>
              <p className="mt-1.5 text-sm text-white/60">You won’t hear new orders or bill requests on this device until it’s opened again.</p>
              <button onClick={() => setAskClose(null)} className="mt-5 w-full rounded-2xl bg-gradient-to-r from-zpink to-zpurple py-3 font-bold" data-testid="stay-open">Keep it open</button>
              <button onClick={() => closeKitchen(askClose)} className="mt-2 w-full rounded-2xl py-3 text-sm font-semibold text-white/60 ring-1 ring-white/10" data-testid="confirm-close">
                {askClose === "logout" ? "Log out" : "Close kitchen"}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

function Kitchen() {
  const [k, setK] = useState<KitchenSession | null | undefined>(undefined);
  const [reason, setReason] = useState("");

  useEffect(() => {
    // Read the saved kitchen login from this device once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setK(getKitchenSession());
  }, []);

  const out = useCallback((why?: string) => {
    kitchenLogout();
    setReason(why ?? "");
    setK(null);
  }, []);

  if (k === undefined) return <Spinner className="min-h-screen bg-night" />;
  if (!k) return <LoginWithReason reason={reason} onIn={setK} />;
  return <Board k={k} onOut={out} />;
}

function LoginWithReason({ reason, onIn }: { reason: string; onIn: (k: KitchenSession) => void }) {
  return (
    <>
      {reason && <div className="fixed inset-x-0 top-0 z-50 bg-red-500 py-2 text-center text-sm font-semibold text-white">{reason}</div>}
      <Login onIn={onIn} />
    </>
  );
}

export default function KitchenView() {
  return (
    <Suspense fallback={<Spinner className="min-h-screen bg-night" />}>
      <Kitchen />
    </Suspense>
  );
}
