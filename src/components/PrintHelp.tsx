"use client";
/**
 * iPhone / iPad: Apple doesn't let websites use Bluetooth (Safari and Chrome on
 * iPhone are the same engine). This explains the way round it — the free
 * Bluefy browser, which has Bluetooth — instead of opening an A4 print page.
 * Kept small and separate so every page can mount it cheaply.
 */
import { AnimatePresence, motion } from "framer-motion";
import { Bluetooth, Copy, Download, Loader2, Printer, RefreshCw, Settings2, Smartphone, Wifi } from "lucide-react";
import { useState } from "react";
import { create } from "zustand";
import { Button, Input, Modal, toast } from "@/components/ui";
import { cancelPrint, choosePairedPrinter, refreshPaired, useNativePicker, usePrinter } from "@/lib/bt-printer";
import { APK_URL, native } from "@/lib/native";

const BLUEFY = "https://apps.apple.com/app/id1492822055";

type S = { open: boolean; fallback?: () => void; kind?: "ios" | "android" };
const useHelp = create<S>(() => ({ open: false }));

/** Show the iPhone printing help. `fallback` = the normal print page. */
export function openPrintHelp(fallback?: () => void) {
  useHelp.setState({ open: true, fallback, kind: isIOS() ? "ios" : "android" });
}

export function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isAndroid() {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** Which browser this is, in plain words (for the help screen). */
function browserName() {
  const ua = navigator.userAgent;
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  if (/MiuiBrowser|XiaoMi/i.test(ua)) return "Mi Browser";
  if (/Firefox|FxiOS/i.test(ua)) return "Firefox";
  if (/; wv\)|FBAN|FBAV|Instagram|WhatsApp/i.test(ua)) return "an app's built-in browser (like WhatsApp)";
  if (/OPR|Opera/i.test(ua)) return "Opera";
  if (/UCBrowser/i.test(ua)) return "UC Browser";
  if (/Chrome/i.test(ua)) return "Chrome";
  return "this browser";
}

const CHROME_PLAY = "https://play.google.com/store/apps/details?id=com.android.chrome";
/** Opens this same page in Chrome (Android intent link). */
function chromeLink() {
  const { host, pathname, search } = location;
  return `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(CHROME_PLAY)};end`;
}

/** Android, but this browser has no Bluetooth: one tap to reopen in Chrome. */
function AndroidHelp({ fallback, close }: { fallback?: () => void; close: () => void }) {
  const name = browserName();
  const isChrome = name === "Chrome";
  return (
    <div className="space-y-4 text-sm" data-testid="android-print-help">
      <p className="rounded-2xl bg-amber-50 p-3 text-amber-900">
        {isChrome ? (
          <>Bluetooth printing is switched off in this copy of Chrome. Please update Chrome from the Play Store, then try again.</>
        ) : (
          <>You&apos;re using <b>{name}</b>. It can&apos;t connect to Bluetooth printers. <b>Chrome</b> can, and it prints straight away.</>
        )}
      </p>
      <a href={APK_URL} download className="block" data-testid="get-android-app">
        <Button size="lg" className="w-full"><Download className="size-4" /> Get the ZappShop Android app</Button>
      </a>
      <p className="-mt-2 text-center text-xs text-ink/50">Best choice: prints instantly to any Bluetooth printer, like Zomato.</p>
      {isChrome ? (
        <a href={CHROME_PLAY} target="_blank" rel="noreferrer" className="block">
          <Button size="lg" variant="secondary" className="w-full">Or update Chrome</Button>
        </a>
      ) : (
        <a href={chromeLink()} className="block" data-testid="open-in-chrome">
          <Button size="lg" variant="secondary" className="w-full">Or open in Chrome</Button>
        </a>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-ink/65">
        <li>In Chrome, tap <b>Print</b> again.</li>
        <li>A list of nearby printers opens. Choose yours (e.g. &quot;pocketPOS lite&quot;). Only the first time.</li>
        <li>If Chrome asks for <b>Nearby devices</b> or <b>Location</b>, tap <b>Allow</b>.</li>
      </ol>
      <p className="text-xs text-ink/50">Tip: install ZappShop from Chrome (menu ⋮ → Add to Home screen) so it always opens in Chrome.</p>
      {fallback && (
        <button
          onClick={() => {
            close();
            fallback();
          }}
          className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-zpurple hover:underline"
        >
          <Printer className="size-3.5" /> Print another way
        </button>
      )}
    </div>
  );
}

export function PrintHelp() {
  const { open, fallback, kind } = useHelp();
  const close = () => useHelp.setState({ open: false });
  async function copy() {
    const url = location.origin + "/dashboard/billing";
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied. Paste it in Bluefy.");
    } catch {
      toast.error(url);
    }
  }
  return (
    <Modal open={open} onClose={close} title={kind === "android" ? "Print to Bluetooth printer" : "Print from iPhone"}>
      {kind === "android" ? <AndroidHelp fallback={fallback} close={close} /> : (
      <div className="space-y-4 text-sm" data-testid="ios-print-help">
        <p className="rounded-2xl bg-amber-50 p-3 text-amber-900">
          Apple doesn&apos;t allow websites to use Bluetooth on iPhone (in Safari or Chrome). Zomato and Swiggy can because they&apos;re App Store apps. Here&apos;s the free way round it:
        </p>
        <ol className="space-y-3">
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zpurple text-xs font-bold text-white">1</span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Install the free &quot;Bluefy&quot; browser</p>
              <p className="text-ink/55">A browser like Safari, but with Bluetooth.</p>
              <a href={BLUEFY} target="_blank" rel="noreferrer" className="mt-1.5 inline-block" data-testid="bluefy-link">
                <Button size="sm" variant="secondary"><Bluetooth className="size-4" /> Get Bluefy (App Store)</Button>
              </a>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zpurple text-xs font-bold text-white">2</span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Open ZappShop in Bluefy</p>
              <p className="text-ink/55">Copy the link, paste it in Bluefy&apos;s address bar and log in once.</p>
              <Button size="sm" variant="secondary" className="mt-1.5" onClick={copy} data-testid="copy-link"><Copy className="size-4" /> Copy ZappShop link</Button>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zpurple text-xs font-bold text-white">3</span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Quick Bill → Connect printer</p>
              <p className="text-ink/55">Switch the printer on, tap <b>Find printer</b>, choose it (e.g. &quot;pocketPOS lite&quot;), then <b>Test print</b>. After that, Print works in a second.</p>
            </div>
          </li>
        </ol>
        <p className="flex items-start gap-2 rounded-2xl bg-mist p-3 text-ink/65">
          <Smartphone className="mt-0.5 size-4 shrink-0" /> An Android phone or tablet works straight away in Chrome. No extra app needed.
        </p>
        {fallback && (
          <button
            onClick={() => {
              close();
              fallback();
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-zpurple hover:underline"
            data-testid="ios-print-other"
          >
            <Printer className="size-3.5" /> Print another way (AirPrint / save as PDF)
          </button>
        )}
      </div>
      )}
    </Modal>
  );
}

/** While connecting / printing: what is happening, with a Cancel button, so the page never feels stuck. */
export function PrintStatus() {
  const { step, progress, status } = usePrinter();
  const busy = !!step && (status === "connecting" || status === "printing");
  return (
    <AnimatePresence>
      {busy && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] mx-auto max-w-sm rounded-2xl bg-ink p-3 text-white shadow-2xl lg:bottom-6"
          data-testid="print-status"
        >
          <div className="flex items-center gap-3">
            <Loader2 className="size-5 shrink-0 animate-spin text-zpink-soft" />
            <p className="min-w-0 flex-1 text-sm font-semibold">{step}</p>
            <button onClick={cancelPrint} className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/25" data-testid="print-cancel">
              Cancel
            </button>
          </div>
          {status === "printing" && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.max(4, progress)}%` }} />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Android app: "Choose your printer" from the phone's paired Bluetooth devices. */
export function NativePrinterPicker() {
  const { open, devices } = useNativePicker();
  const printers = devices.filter((d) => d.printer);
  const others = devices.filter((d) => !d.printer);
  const [ip, setIp] = useState("");
  const useLan = () => {
    const v = ip.trim();
    if (!/^[\w.-]+(:\d{2,5})?$/.test(v)) return toast.error("Type the printer's IP address, e.g. 192.168.1.50");
    choosePairedPrinter({ name: `Wi-Fi printer ${v}`, address: `lan:${v}`, printer: true });
  };
  const row = (d: { name: string; address: string }, hot: boolean) => (
    <button
      key={d.address}
      onClick={() => choosePairedPrinter(devices.find((x) => x.address === d.address) ?? null)}
      className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition ${hot ? "bg-zpink-50 ring-zpurple/30" : "bg-white ring-ink/10"}`}
      data-testid="paired-device"
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${hot ? "bg-zpurple text-white" : "bg-mist text-ink/50"}`}>
        {hot ? <Printer className="size-5" /> : <Bluetooth className="size-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{d.name}</span>
        <span className="block text-xs text-ink/45">{d.address}</span>
      </span>
    </button>
  );
  return (
    <Modal open={open} onClose={() => choosePairedPrinter(null)} title="Choose your printer">
      <div className="space-y-3 text-sm" data-testid="native-picker">
        {devices.length === 0 ? (
          <div className="rounded-2xl bg-amber-50 p-4 text-amber-900">
            <p className="font-bold">No paired printer yet</p>
            <p className="mt-1">Switch the printer on, then tap <b>Pair a printer</b>. Find it in the list (e.g. &quot;pocketPOS lite&quot;) and pair it. If it asks for a PIN, try <b>0000</b> or <b>1234</b>. Then come back and tap <b>Refresh</b>.</p>
          </div>
        ) : (
          <>
            {printers.map((d) => row(d, true))}
            {others.length > 0 && <p className="pt-1 text-xs font-bold uppercase tracking-wide text-ink/40">{printers.length ? "Other paired devices" : "Paired devices: tap your printer"}</p>}
            {others.map((d) => row(d, false))}
          </>
        )}
        <div className="rounded-2xl bg-mist p-3" data-testid="lan-printer">
          <p className="flex items-center gap-1.5 font-bold"><Wifi className="size-4" /> Wi-Fi / LAN printer</p>
          <p className="mt-0.5 text-xs text-ink/55">Network receipt printers (port 9100). Print a self-test page on the printer to see its IP address. This phone must be on the same Wi-Fi.</p>
          <div className="mt-2 flex gap-2">
            <Input inputMode="decimal" placeholder="192.168.1.50" value={ip} onChange={(e) => setIp(e.target.value)} data-testid="lan-ip" />
            <Button onClick={useLan}>Use</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button variant="secondary" onClick={() => native()?.openBluetoothSettings()} data-testid="pair-printer">
            <Settings2 className="size-4" /> Pair a printer
          </Button>
          <Button variant="secondary" onClick={refreshPaired} data-testid="refresh-paired">
            <RefreshCw className="size-4" /> Refresh
          </Button>
        </div>
      </div>
    </Modal>
  );
}
