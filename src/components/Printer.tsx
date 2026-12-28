"use client";

import { Bluetooth, BluetoothSearching, Check, Download, Printer as PrinterIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { isAndroid, isIOS, openPrintHelp } from "@/components/PrintHelp";
import { Button, errMsg, Modal, toast } from "@/components/ui";
import { bluetoothSupported, connectPrinter, forgetPrinter, loadPrinter, printBytes, printerLog, printInBackground, setAutoPrint, setPaperWidth, usePrinter } from "@/lib/bt-printer";
import { kotBytes, kotLines, receiptBytes, testPageBytes } from "@/lib/escpos";
import { drawerOn, getStation, setDrawer, setStation } from "@/lib/station";
import { APK_URL, isNativeApp } from "@/lib/native";
import type { Invoice, Order, Store } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Is Bluetooth printing possible here? (false during server render.) */
export function useBluetooth() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    loadPrinter();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only check
    setOk(bluetoothSupported());
  }, []);
  return ok;
}

/**
 * Print a bill on the Bluetooth printer. Falls back to the browser's print
 * page (`fallback`) where Bluetooth isn't available (iPhone, Firefox…).
 * Must be called from a tap.
 */
export async function printBill(store: Store, inv: Invoice, opts: { draft?: boolean; title?: string; fallback: () => void }) {
  if (!bluetoothSupported()) return isIOS() || isAndroid() ? openPrintHelp(opts.fallback) : opts.fallback();
  try {
    const done = await printBytes((width) => receiptBytes(store, inv, { draft: opts.draft, title: opts.title, width }));
    if (done) toast.success("Printed ✓");
    else if (!usePrinter.getState().remembered && !isNativeApp()) toast.error("Printer not in the list? Get the ZappShop Android app (Printer button → Get the app). It prints to every Bluetooth printer.");
  } catch (e) {
    toast.error(errMsg(e));
  }
}

type TicketOpts = { noun?: string; storeName?: string };

/** Kitchen ticket for an order, from a tap (Print button on the order card). */
export async function printTicket(order: Order, opts: TicketOpts) {
  if (!bluetoothSupported()) return openPrintHelp();
  try {
    const done = await printBytes((width) => kotBytes(order, { ...opts, width }));
    if (done) toast.success(`Order #${order.number} printed ✓`);
  } catch (e) {
    toast.error(errMsg(e));
  }
}

/** New orders arrived: print them by themselves if "Auto-print" is on. */
export function autoPrintOrders(orders: Order[], opts: TicketOpts) {
  if (!orders.length || !bluetoothSupported() || !usePrinter.getState().autoPrint) return;
  for (const o of orders.filter((x) => kotLines(x.lines).length > 0))
    printInBackground((width) => kotBytes(o, { ...opts, width }))
      .then((done) => done && toast.success(`Order #${o.number} printed ✓`))
      .catch((e) => toast.error(`Order #${o.number} not printed: ${errMsg(e)}`));
}

/** Small status button: "Printer ✓ pocketPOS" / "Connect printer". Opens the printer settings. */
export function PrinterChip({ className, dark, kitchen, stations }: { className?: string; dark?: boolean; kitchen?: boolean; stations?: string[] }) {
  const ok = useBluetooth();
  const { status, name, remembered, autoPrint } = usePrinter();
  const [open, setOpen] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only check
    setIos(isIOS() || isAndroid());
  }, []);
  if (!ok && ios)
    return (
      <button onClick={() => openPrintHelp()} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1", dark ? "bg-white/5 text-white/70 ring-white/10" : "bg-white text-ink/70 ring-ink/10", className)} data-testid="printer-chip-ios">
        <PrinterIcon className="size-3.5" /> Bluetooth printer
      </button>
    );
  if (!ok) return null;
  const on = status === "connected" || status === "printing";
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition",
          dark
            ? on ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30" : "bg-white/5 text-white/70 ring-white/10"
            : on ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-ink/70 ring-ink/10 hover:ring-zpurple/40",
          className,
        )}
        data-testid="printer-chip"
      >
        {status === "connecting" ? <BluetoothSearching className="size-3.5 animate-pulse" /> : <PrinterIcon className="size-3.5" />}
        <span className={cn("max-w-32 truncate", dark && "hidden sm:inline")}>{on ? name || "Printer" : remembered ? `${name || "Printer"} · tap to connect` : "Connect printer"}</span>
        {kitchen && autoPrint && <span className="rounded-full bg-current/10 px-1.5 text-[10px]">AUTO</span>}
        {on && <Check className="size-3.5" />}
      </button>
      <PrinterSettings open={open} onClose={() => setOpen(false)} kitchen={kitchen} stations={stations} />
    </>
  );
}

/** This device: which kitchen section it shows / prints, and the cash drawer. */
export function DeviceOptions({ stations, kitchen }: { stations: string[]; kitchen?: boolean }) {
  const [station, setSt] = useState("");
  const [drawer, setDr] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read this device's saved choice
    setSt(getStation());
    setDr(drawerOn());
  }, []);
  return (
    <div className="space-y-2">
      {stations.length > 0 && (
        <label className="block rounded-2xl bg-mist p-4" data-testid="station-pick">
          <span className="block font-bold">Kitchen section on this device</span>
          <span className="block text-xs text-ink/55">Shows and prints only these dishes (e.g. a bar tablet gets only drinks).</span>
          <select className="mt-2 h-10 w-full rounded-xl border border-ink/10 bg-white px-2 text-sm" value={station} onChange={(e) => { setStation(e.target.value); setSt(e.target.value); toast.success(e.target.value ? `This device: ${e.target.value} only` : "This device: all dishes"); }}>
            <option value="">All dishes</option>
            <option value="Main kitchen">Main kitchen (dishes without a section)</option>
            {stations.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
        </label>
      )}
      {!kitchen && (
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-mist p-4" data-testid="drawer-toggle">
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Open cash drawer</span>
            <span className="block text-xs text-ink/55">For drawers plugged into the receipt printer: opens on cash bills.</span>
          </span>
          <input type="checkbox" className="size-6 accent-zpurple" checked={drawer} onChange={(e) => { setDrawer(e.target.checked); setDr(e.target.checked); }} />
        </label>
      )}
    </div>
  );
}

export function PrinterSettings({ open, onClose, kitchen, stations = [] }: { open: boolean; onClose: () => void; kitchen?: boolean; stations?: string[] }) {
  const { status, name, width, remembered, autoPrint } = usePrinter();
  const on = status === "connected" || status === "printing";
  const [busy, setBusy] = useState(false);
  const app = isNativeApp();
  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

  async function connect(pick: boolean) {
    setBusy(true);
    try {
      if (await connectPrinter(pick)) toast.success("Printer connected ✓");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    setBusy(true);
    try {
      if (await printBytes(testPageBytes)) toast.success("Test page sent ✓");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Bluetooth printer">
      <div className="space-y-5" data-testid="printer-settings">
        <div className={cn("flex items-center gap-3 rounded-2xl p-4", on ? "bg-emerald-50" : "bg-mist")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", on ? "bg-emerald-500 text-white" : "bg-white text-ink/50")}>
            <Bluetooth className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold">{name || "No printer yet"}</p>
            <p className="text-xs text-ink/55">{on ? "Connected. Bills print in a second." : remembered ? "Saved. Connects by itself when you print." : "Pick your printer once. We remember it."}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => connect(true)} loading={busy && status === "connecting"} data-testid="printer-connect">
            <BluetoothSearching className="size-4" /> {remembered ? "Change printer" : app ? "Choose printer" : "Find printer"}
          </Button>
          <Button variant="secondary" onClick={test} disabled={busy} data-testid="printer-test">
            <PrinterIcon className="size-4" /> Test print
          </Button>
        </div>

        {kitchen && (
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-zpink-50/60 p-4" data-testid="auto-print">
            <span className="min-w-0 flex-1">
              <span className="block font-bold">Auto-print new orders</span>
              <span className="block text-xs text-ink/55">Every new order prints a kitchen ticket by itself. Keep this screen open.</span>
            </span>
            <input type="checkbox" className="size-6 accent-zpurple" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} data-testid="auto-print-toggle" />
          </label>
        )}

        <DeviceOptions stations={stations} kitchen={kitchen} />

        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Paper size</p>
          <div className="grid grid-cols-2 gap-2">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                onClick={() => setPaperWidth(w)}
                className={cn("rounded-xl border py-2.5 text-sm font-bold transition", width === w ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60")}
                data-testid={`paper-${w}`}
              >
                {w} mm {w === 58 ? "(small, 2 inch)" : "(big, 3 inch)"}
              </button>
            ))}
          </div>
        </div>

        {app ? (
          <div className="rounded-2xl bg-zpink-50/60 p-4 text-xs leading-relaxed text-ink/65" data-testid="native-steps">
            <p className="mb-1 font-bold text-ink/80">First time?</p>
            1. Switch the printer on. Pair it once in phone <b>Settings → Bluetooth</b> (PIN 0000 or 1234), like for Zomato or Swiggy.<br />
            2. Tap <b>Choose printer</b> and pick it (e.g. &quot;pocketPOS lite&quot;). If asked, allow <b>Nearby devices</b>.<br />
            3. Tap <b>Test print</b>. Done. After this, <b>Print</b> prints instantly.
          </div>
        ) : (
          <div className="rounded-2xl bg-zpink-50/60 p-4 text-xs leading-relaxed text-ink/65">
            <p className="mb-1 font-bold text-ink/80">First time?</p>
            1. Switch the printer on and turn on Bluetooth on this phone.<br />
            2. Tap <b>Find printer</b> and choose it from the list (e.g. &quot;pocketPOS lite&quot;).<br />
            3. Tap <b>Test print</b>. Done. After this, the <b>Print</b> button prints straight away.
          </div>
        )}
        {!app && android && (
          <a href={APK_URL} download className="block rounded-2xl bg-ink p-4 text-white" data-testid="settings-get-app">
            <span className="flex items-center gap-2 font-bold"><Download className="size-4" /> Printer not in the list? Get the Android app</span>
            <span className="mt-1 block text-xs text-white/70">The ZappShop app prints to every Bluetooth printer, including old-style ones, instantly, like Zomato.</span>
          </a>
        )}

        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(printerLog());
              toast.success("Printer log copied. Paste it to ZappShop support.");
            } catch {
              toast.error("Couldn't copy the log on this phone.");
            }
          }}
          className="w-full text-center text-xs font-semibold text-ink/50 hover:underline"
          data-testid="copy-printer-log"
        >
          Problem printing? Copy printer log for support
        </button>
        {remembered && (
          <button onClick={forgetPrinter} className="w-full text-center text-xs font-semibold text-red-500 hover:underline">
            Forget this printer
          </button>
        )}
      </div>
    </Modal>
  );
}
