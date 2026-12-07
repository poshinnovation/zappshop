"use client";

import { Bluetooth, BluetoothSearching, Check, Printer as PrinterIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { isAndroid, isIOS, openPrintHelp } from "@/components/PrintHelp";
import { Button, errMsg, Modal, toast } from "@/components/ui";
import { bluetoothSupported, connectPrinter, forgetPrinter, loadPrinter, printBytes, printerLog, setPaperWidth, usePrinter } from "@/lib/bt-printer";
import { receiptBytes, testPageBytes } from "@/lib/escpos";
import type { Invoice, Store } from "@/lib/types";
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
  } catch (e) {
    toast.error(errMsg(e));
  }
}

/** Small status button: "Printer ✓ pocketPOS" / "Connect printer". Opens the printer settings. */
export function PrinterChip({ className }: { className?: string }) {
  const ok = useBluetooth();
  const { status, name, remembered } = usePrinter();
  const [open, setOpen] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only check
    setIos(isIOS() || isAndroid());
  }, []);
  if (!ok && ios)
    return (
      <button onClick={() => openPrintHelp()} className={cn("inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink/70 ring-1 ring-ink/10", className)} data-testid="printer-chip-ios">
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
          on ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-ink/70 ring-ink/10 hover:ring-zpurple/40",
          className,
        )}
        data-testid="printer-chip"
      >
        {status === "connecting" ? <BluetoothSearching className="size-3.5 animate-pulse" /> : <PrinterIcon className="size-3.5" />}
        <span className="max-w-32 truncate">{on ? name || "Printer" : remembered ? `${name || "Printer"} · tap to connect` : "Connect printer"}</span>
        {on && <Check className="size-3.5" />}
      </button>
      <PrinterSettings open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function PrinterSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { status, name, width, remembered } = usePrinter();
  const on = status === "connected" || status === "printing";
  const [busy, setBusy] = useState(false);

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
            <BluetoothSearching className="size-4" /> {remembered ? "Change printer" : "Find printer"}
          </Button>
          <Button variant="secondary" onClick={test} disabled={busy} data-testid="printer-test">
            <PrinterIcon className="size-4" /> Test print
          </Button>
        </div>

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

        <div className="rounded-2xl bg-zpink-50/60 p-4 text-xs leading-relaxed text-ink/65">
          <p className="mb-1 font-bold text-ink/80">First time?</p>
          1. Switch the printer on and turn on Bluetooth on this phone.<br />
          2. Tap <b>Find printer</b> and choose it from the list (e.g. &quot;pocketPOS lite&quot;). No pairing in phone settings needed.<br />
          3. Tap <b>Test print</b>. Done. After this, the <b>Print</b> button prints straight away.
          <p className="mt-2">Not in the list? Your printer may only have old-style Bluetooth. Use <b>Other ways to print</b> on the bill instead.</p>
        </div>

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
