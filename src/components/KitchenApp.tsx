"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, ChefHat, Download, EllipsisVertical, Loader2, Lock, Share, SquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { isIOS, isStandalone, pushSupported } from "@/lib/push";
import { APK_URL, isNativeApp } from "@/lib/native";
import { cn } from "@/lib/utils";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    __zsInstall?: InstallEvent | null;
  }
}
export type AppKind = "kitchen" | "owner";
const INSTALLED_KEY: Record<AppKind, string> = { kitchen: "zappshop-kitchen-installed", owner: "zappshop-owner-installed" };
const APP_NAME: Record<AppKind, string> = { kitchen: "Kitchen", owner: "ZappShop" };

/**
 * "Install app" state. Chrome's one-time install signal is caught by a tiny
 * script in the kitchen layout as soon as the page starts loading, so it is
 * never missed. The button shows until the kitchen runs as the installed app.
 */
export function useInstall(app: AppKind = "kitchen") {
  const [s, setS] = useState({ standalone: true, ios: false, evt: null as InstallEvent | null, installed: false, android: false });
  useEffect(() => {
    const read = () =>
      setS({
        // Inside the ZappShop Android app there's nothing to install.
        standalone: isStandalone() || isNativeApp(),
        android: /Android/i.test(navigator.userAgent),
        ios: isIOS(),
        evt: window.__zsInstall ?? null,
        installed: localStorage.getItem(INSTALLED_KEY[app]) === "1",
      });
    read();
    window.addEventListener("zs-install", read);
    return () => window.removeEventListener("zs-install", read);
  }, [app]);
  // Hidden only inside the installed app. In the browser it stays (if already
  // installed, the help sheet says to open it from the home screen).
  const show = !s.standalone;
  async function install(): Promise<"prompted" | "help"> {
    const e = window.__zsInstall;
    if (!e) return "help";
    await e.prompt();
    const choice = await e.userChoice?.catch(() => null);
    if (choice?.outcome === "accepted") localStorage.setItem(INSTALLED_KEY[app], "1");
    window.__zsInstall = null;
    window.dispatchEvent(new Event("zs-install"));
    return "prompted";
  }
  return { ...s, show, install };
}

/** Always-visible "Install app" button (top bar), with step-by-step help when the phone has no one-tap install. */
export function InstallButton({ className, label = true, app = "kitchen" }: { className?: string; label?: boolean; app?: AppKind }) {
  const ins = useInstall(app);
  const [help, setHelp] = useState(false);
  if (!ins.show) return null;
  return (
    <>
      <button
        onClick={async () => {
          if ((await ins.install()) === "help") setHelp(true);
        }}
        className={cn("inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-bold text-white shadow-[0_0_18px_rgba(147,51,234,0.55)]", className)}
        data-testid="install-app"
      >
        <Download className="size-4" /> {label && <span>Install app</span>}
      </button>
      <InstallHelp open={help} onClose={() => setHelp(false)} ios={ins.ios} installed={ins.installed} app={app} />
    </>
  );
}

/** Phone: full-width "Install app" strip under the top bar (hidden inside the installed app). */
export function InstallBanner({ app = "kitchen" }: { app?: AppKind }) {
  const ins = useInstall(app);
  const [help, setHelp] = useState(false);
  if (!ins.show) return null;
  // Android: offer the real ZappShop app (prints to any Bluetooth printer).
  if (ins.android)
    return (
      <a href={APK_URL} download className="flex w-full items-center gap-3 bg-gradient-to-r from-zpurple-deep to-zpurple px-4 py-2.5 text-left text-white sm:hidden" data-testid="apk-banner">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/15"><Download className="size-4" /></span>
        <span className="min-w-0 flex-1 text-sm leading-tight"><b>Get the ZappShop Android app</b><span className="block text-xs text-white/70">Prints instantly to your Bluetooth printer</span></span>
        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-zpurple">Download</span>
      </a>
    );
  return (
    <>
      <button
        onClick={async () => {
          if ((await ins.install()) === "help") setHelp(true);
        }}
        className="flex w-full items-center gap-3 bg-gradient-to-r from-zpurple-deep to-zpurple px-4 py-2.5 text-left text-white sm:hidden"
        data-testid="install-banner"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/15"><Download className="size-4" /></span>
        <span className="min-w-0 flex-1 text-sm leading-tight"><b>Install the {APP_NAME[app]} app</b><span className="block text-xs text-white/70">{app === "owner" ? "Opens in one tap from your home screen" : "Full screen, with order alerts"}</span></span>
        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-zpurple">Install</span>
      </button>
      <InstallHelp open={help} onClose={() => setHelp(false)} ios={ins.ios} installed={ins.installed} app={app} />
    </>
  );
}

function Step({ icon, children, hot }: { icon: React.ReactNode; children: React.ReactNode; hot?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl", hot ? "bg-brand" : "bg-white/10")}>{icon}</span>
      <span>{children}</span>
    </li>
  );
}

function IosSteps({ app }: { app: AppKind }) {
  return (
    <ol className="mt-4 space-y-3 text-sm">
      <Step icon={<Share className="size-4" />}>Tap the <b>Share</b> button (square with an arrow) at the bottom of Safari.</Step>
      <Step icon={<SquarePlus className="size-4" />}>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</Step>
      <Step icon={<ChefHat className="size-4" />} hot>Open <b>{APP_NAME[app]}</b> from your Home Screen.</Step>
    </ol>
  );
}

export function InstallHelp({ open, onClose, ios, installed, app = "kitchen" }: { open: boolean; onClose: () => void; ios: boolean; installed: boolean; app?: AppKind }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] grid place-items-end bg-black/60 p-4 text-white backdrop-blur-sm sm:place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-night-2 p-6 ring-1 ring-white/10" data-testid={ios ? "ios-help" : "install-help"}>
            <p className="font-display text-xl font-bold">{ios ? "Install on iPhone" : `Install the ${APP_NAME[app]} app`}</p>
            {installed && !ios && <p className="mt-2 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">Already installed on this phone? Open <b>{APP_NAME[app]}</b> from your home screen or app list.</p>}
            {ios ? (
              <>
                <p className="mt-1 text-sm text-white/60">Open this page in <b className="text-white">Safari</b>, then:</p>
                <IosSteps app={app} />
              </>
            ) : (
              <ol className="mt-4 space-y-3 text-sm">
                <Step icon={<EllipsisVertical className="size-4" />}>Tap the <b>⋮ menu</b> at the top right of Chrome (on a computer: the install icon in the address bar).</Step>
                <Step icon={<SquarePlus className="size-4" />}>Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.</Step>
                <Step icon={<ChefHat className="size-4" />} hot>Open <b>{APP_NAME[app]}</b> from your home screen.</Step>
              </ol>
            )}
            <p className="mt-4 rounded-xl bg-white/5 p-3 text-xs text-white/60">{app === "owner" ? "ZappShop opens full screen in one tap from your home screen." : "The app opens full screen and new orders pop up with a sound even when it is closed."}</p>
            <button onClick={onClose} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-zpink to-zpurple py-3 font-bold">Got it</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export type AlertState = "loading" | "granted" | "default" | "denied" | "needs-install" | "unsupported";

/** Can this device get order alerts, and has it allowed them? */
export function alertState(): AlertState {
  if (typeof window === "undefined") return "loading";
  if (pushSupported()) return Notification.permission as "granted" | "default" | "denied";
  if (isIOS() && !isStandalone()) return "needs-install"; // iPhone: alerts only work in the installed app
  return "unsupported"; // old phone/browser: nothing we can turn on
}

/** Re-checks the permission whenever the screen comes back (e.g. after changing it in Settings). */
export function useAlertState() {
  const [st, setSt] = useState<AlertState>("loading");
  useEffect(() => {
    const read = () => setSt(alertState());
    read();
    const onVis = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", read);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", read);
    };
  }, []);
  return [st, () => setSt(alertState())] as const;
}

/**
 * Full-screen step shown every time the kitchen opens, until notifications are
 * allowed. There is no skip: if they were blocked, it shows how to allow them.
 */
export function AlertsGate({ state, onAllow, onRecheck, onStart, needsTap }: { state: AlertState; onAllow: () => Promise<void>; onRecheck: () => void; onStart: () => void; needsTap: boolean }) {
  const [busy, setBusy] = useState(false);
  const ios = typeof window !== "undefined" && isIOS();
  const app = typeof window !== "undefined" && isStandalone();
  if (state === "loading") return null;
  const blocking = state === "default" || state === "denied" || state === "needs-install";
  if (!blocking && !needsTap) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-night/95 p-6 text-center text-white backdrop-blur" data-testid="alerts-gate" data-state={state}>
      <div className="w-full max-w-sm">
        <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} className={cn("neon-box mx-auto grid size-24 place-items-center rounded-full", state === "denied" ? "bg-red-500/80" : "bg-brand")}>
          {state === "denied" ? <BellOff className="size-11" /> : <Bell className="size-11" />}
        </motion.span>

        {state === "default" && (
          <>
            <p className="mt-6 font-display text-3xl font-bold">Turn on order alerts</p>
            <p className="mt-2 text-white/65">So the kitchen never misses an order, even when this screen is off or the app is closed. Tap below, then choose <b className="text-white">Allow</b>.</p>
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onAllow();
                } finally {
                  setBusy(false);
                }
              }}
              className="mt-7 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-zpink to-zpurple py-4 text-lg font-bold shadow-lg shadow-zpurple/40 disabled:opacity-60"
              data-testid="allow-alerts"
            >
              {busy ? <Loader2 className="size-5 animate-spin" /> : <Bell className="size-5" />} Allow notifications
            </button>
          </>
        )}

        {state === "denied" && (
          <>
            <p className="mt-6 font-display text-3xl font-bold">Notifications are blocked</p>
            <p className="mt-2 text-white/65">The kitchen needs notifications to alert you about new orders. Turn them on, then come back here:</p>
            <ol className="mt-5 space-y-3 text-left text-sm">
              {ios ? (
                <>
                  <Step icon={<span className="text-xs font-bold">1</span>}>Open the iPhone <b>Settings</b> app → <b>Notifications</b>.</Step>
                  <Step icon={<span className="text-xs font-bold">2</span>}>Tap <b>Kitchen</b> and switch on <b>Allow Notifications</b>.</Step>
                </>
              ) : app ? (
                <>
                  <Step icon={<span className="text-xs font-bold">1</span>}>Press and hold the <b>Kitchen</b> app icon → <b>App info</b>.</Step>
                  <Step icon={<span className="text-xs font-bold">2</span>}>Tap <b>Notifications</b> and switch them <b>on</b>.</Step>
                </>
              ) : (
                <>
                  <Step icon={<Lock className="size-4" />}>Tap the <b>lock / settings icon</b> left of the web address at the top.</Step>
                  <Step icon={<Bell className="size-4" />}>Tap <b>Permissions</b> (or <b>Site settings</b>) → <b>Notifications</b> → <b>Allow</b>.</Step>
                </>
              )}
            </ol>
            <button onClick={() => (alertState() === "denied" ? location.reload() : onRecheck())} className="mt-7 w-full rounded-2xl bg-gradient-to-r from-zpink to-zpurple py-4 font-bold" data-testid="recheck-alerts">
              I’ve turned them on
            </button>
          </>
        )}

        {state === "needs-install" && (
          <>
            <p className="mt-6 font-display text-3xl font-bold">Install the app for order alerts</p>
            <p className="mt-2 text-white/65">On iPhone, notifications only work in the installed Kitchen app. It takes 10 seconds:</p>
            <div className="text-left"><IosSteps app="kitchen" /></div>
            <p className="mt-5 rounded-xl bg-white/5 p-3 text-xs text-white/55">Then open Kitchen from your Home Screen and tap <b className="text-white">Allow</b>. Needs iOS 16.4 or newer.</p>
          </>
        )}

        {!blocking && needsTap && (
          <button onClick={onStart} className="mt-6 block w-full" data-testid="start-kitchen">
            <span className="block font-display text-3xl font-bold">Tap to start the kitchen screen</span>
            <span className="mt-2 block text-white/60">This turns on the order bell. Keep this screen open.</span>
            <span className="mt-6 inline-block rounded-2xl bg-gradient-to-r from-zpink to-zpurple px-8 py-3.5 font-bold">Start</span>
          </button>
        )}
      </div>
    </div>
  );
}
