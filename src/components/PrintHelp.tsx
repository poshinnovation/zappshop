"use client";
/**
 * iPhone / iPad: Apple doesn't let websites use Bluetooth (Safari and Chrome on
 * iPhone are the same engine). This explains the way round it — the free
 * Bluefy browser, which has Bluetooth — instead of opening an A4 print page.
 * Kept small and separate so every page can mount it cheaply.
 */
import { Bluetooth, Copy, Printer, Smartphone } from "lucide-react";
import { create } from "zustand";
import { Button, Modal, toast } from "@/components/ui";

const BLUEFY = "https://apps.apple.com/app/id1492822055";

type S = { open: boolean; fallback?: () => void };
const useHelp = create<S>(() => ({ open: false }));

/** Show the iPhone printing help. `fallback` = the normal print page. */
export function openPrintHelp(fallback?: () => void) {
  useHelp.setState({ open: true, fallback });
}

export function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function PrintHelp() {
  const { open, fallback } = useHelp();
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
    <Modal open={open} onClose={close} title="Print from iPhone">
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
    </Modal>
  );
}
