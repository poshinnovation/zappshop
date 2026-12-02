"use client";

import { Printer } from "lucide-react";
import { useState } from "react";
import { Button, Modal, toast, Toggle } from "@/components/ui";
import { buildPrintMenu, DEFAULT_PRINT, type PrintOptions } from "@/lib/print-menu";
import type { Category, Item, Store } from "@/lib/types";
import { cn } from "@/lib/utils";

const KEY = "zappshop-print-menu";

/** "Print menu" button + options. Opens a print-ready page the owner saves as PDF. */
export function PrintMenuButton({ store, categories, items }: { store: Store; categories: Category[]; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const [o, setO] = useState<PrintOptions>(() => {
    if (typeof window === "undefined") return DEFAULT_PRINT;
    try {
      return { ...DEFAULT_PRINT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
      return DEFAULT_PRINT;
    }
  });
  const set = <K extends keyof PrintOptions>(k: K, v: PrintOptions[K]) => setO((x) => ({ ...x, [k]: v }));
  const seg = (on: boolean) => cn("rounded-xl border px-3 py-2 text-xs font-semibold transition", on ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40");

  async function go() {
    localStorage.setItem(KEY, JSON.stringify(o));
    const w = window.open("", "_blank");
    if (!w) return toast.error("Allow pop-ups to open the print page");
    w.document.write("<p style='font-family:sans-serif;padding:20px'>Preparing your menu…</p>");
    const html = await buildPrintMenu(store, categories, items, o);
    w.document.open();
    w.document.write(html);
    w.document.close();
    setOpen(false);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!items.length} data-testid="print-menu"><Printer className="size-4" /> Print menu</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Print menu / save as PDF">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Design</p>
            <div className="grid grid-cols-3 gap-2">
              {([["modern", "Modern", "Colour headings"], ["classic", "Classic", "Elegant serif"], ["minimal", "Minimal", "Black & white"]] as const).map(([id, name, hint]) => (
                <button key={id} type="button" onClick={() => set("design", id)} className={cn(seg(o.design === id), "text-left")} data-testid={`print-${id}`}>
                  <span className="block text-sm font-bold">{name}</span>
                  <span className="font-medium text-ink/45">{hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Paper size</p>
              <div className="flex flex-wrap gap-1.5">
                {(["A4", "A5", "A3", "Letter"] as const).map((p) => <button key={p} type="button" className={seg(o.paper === p)} onClick={() => set("paper", p)}>{p}</button>)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Columns</p>
              <div className="flex gap-1.5">
                {([1, 2, 3] as const).map((n) => <button key={n} type="button" className={seg(o.columns === n)} onClick={() => set("columns", n)}>{n}</button>)}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Toggle checked={o.compact} onChange={(v) => set("compact", v)} label="Compact (fewer pages)" />
            <Toggle checked={o.descriptions} onChange={(v) => set("descriptions", v)} label="Descriptions" />
            <Toggle checked={o.photos} onChange={(v) => set("photos", v)} label="Small photos" />
            <Toggle checked={o.veg} onChange={(v) => set("veg", v)} label="Veg / non-veg dot" />
            <Toggle checked={o.qr} onChange={(v) => set("qr", v)} label="QR code to order" />
          </div>
          <p className="rounded-xl bg-mist p-3 text-xs text-ink/55">
            Tip: for the shortest menu use <b>Compact</b> + <b>3 columns</b> without photos. Sold-out dishes are left out. A new tab opens; click <b>Print / Save as PDF</b> and choose “Save as PDF”.
          </p>
          <Button size="lg" className="w-full" onClick={go} data-testid="print-go"><Printer className="size-4" /> Open print preview</Button>
        </div>
      </Modal>
    </>
  );
}
