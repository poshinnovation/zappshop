"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Barcode, ChevronUp, CloudOff, FileText, MonitorSmartphone, Minus, PauseCircle, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckoutPanel } from "@/components/pos/Checkout";
import { ItemPicker, needsPicker } from "@/components/pos/ItemPicker";
import { useStore } from "@/components/portal/StoreContext";
import { PrinterChip } from "@/components/Printer";
import { Receipt } from "@/components/Receipt";
import { Badge, Button, Card, Input, Modal, PageHeader, toast } from "@/components/ui";
import { fmt, happyNow } from "@/lib/pricing";
import { listCategories, listItems } from "@/lib/api";
import { isLoose, qtyLabel, settingsOf } from "@/lib/gst";
import { useAsync } from "@/lib/hooks";
import { cached, useOfflineSync } from "@/lib/offline";
import { openDisplayLink } from "@/lib/display";
import type { Invoice, Item, Line } from "@/lib/types";
import { cn, inr, lineFor, lineKey, priceLabel, variantsOf } from "@/lib/utils";
import { itemEmoji } from "@/components/store/emoji";
import { itemPhoto } from "@/components/store/photos";

const count = (ls: Line[]) => ls.reduce((n, l) => n + (isLoose(l.unit) ? 1 : l.qty), 0);
const HOLD_KEY = (id: string) => `zappshop-held-bills-${id}`;
type Held = { id: string; name: string; lines: Line[]; at: string };

/** Sends the bill being made to the customer display (/dashboard/display) on a second screen. */
function useDisplay(storeId: string) {
  const ch = useRef<ReturnType<typeof openDisplayLink> | null>(null);
  useEffect(() => {
    const link = openDisplayLink(storeId);
    ch.current = link;
    return () => {
      link.close();
      if (ch.current === link) ch.current = null;
    };
  }, [storeId]);
  return useCallback((msg: unknown) => ch.current?.send(msg), []);
}

export default function BillingPage() {
  const { store } = useStore();
  const s = settingsOf(store);
  const [happy] = useState(() => happyNow(s));
  const items = useAsync(() => cached(store.id, "items", () => listItems(store.id)), [store.id]);
  const cats = useAsync(() => cached(store.id, "categories", () => listCategories(store.id)), [store.id]);
  const { online, pending } = useOfflineSync(store.id, (n) => toast.success(`${n} offline bill${n > 1 ? "s" : ""} uploaded ✓`));
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [lines, setLines] = useState<Line[]>([]);
  const [custom, setCustom] = useState({ name: "", price: "" });
  const [done, setDone] = useState<Invoice | null>(null);
  const [last, setLast] = useState<Invoice | null>(null);
  const [pick, setPick] = useState<Item | null>(null);
  const [sheet, setSheet] = useState(false);
  const [total, setTotal] = useState(0);
  const [held, setHeld] = useState<Held[]>([]);
  const [editQty, setEditQty] = useState<number | null>(null);
  const [scan, setScan] = useState(false);
  const display = useDisplay(store.id);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read held bills saved on this device
      setHeld(JSON.parse(localStorage.getItem(HOLD_KEY(store.id)) || "[]"));
    } catch {
      setHeld([]);
    }
  }, [store.id]);
  const saveHeld = (h: Held[]) => {
    setHeld(h);
    localStorage.setItem(HOLD_KEY(store.id), JSON.stringify(h));
  };

  const all = useMemo(() => items.data ?? [], [items.data]);
  const available = useMemo(() => all.filter((i) => i.available), [all]);
  const usedCats = useMemo(() => (cats.data ?? []).filter((c) => available.some((i) => i.category_id === c.id)), [cats.data, available]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return available.filter((i) => cat === "all" || i.category_id === cat);
    return available.filter((i) => i.name.toLowerCase().includes(t) || i.code?.toLowerCase() === t || i.barcode === q.trim() || i.code?.toLowerCase().startsWith(t));
  }, [available, q, cat]);
  const inBill = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) if (l.item_id) m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.qty);
    return m;
  }, [lines]);
  const n = count(lines);

  const onTotal = useCallback((t: number, info: { discount: number; tax: number }) => {
    setTotal(t);
    display({ type: "bill", store: store.name, upi: store.upi_id, lines, total: t, discount: info.discount, tax: info.tax });
  }, [display, lines, store.name, store.upi_id]);

  function add(line: Line) {
    setLines((ls) => {
      const i = line.item_id && !isLoose(line.unit) ? ls.findIndex((l) => lineKey(l) === lineKey(line)) : -1;
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, qty: l.qty + line.qty } : l));
      return [...ls, line];
    });
  }
  function tap(it: Item) {
    if (it.track_stock && Number(it.stock ?? 0) - (inBill.get(it.id) ?? 0) <= 0) toast.error(`${it.name}: no stock left (billing anyway)`);
    if (needsPicker(it)) setPick(it);
    else add(lineFor(it, variantsOf(it)[0], [], store.settings ?? {}));
  }
  function takeOne(it: Item) {
    setLines((ls) => {
      let i = -1;
      ls.forEach((l, k) => l.item_id === it.id && (i = k));
      if (i < 0) return ls;
      return ls[i].qty > 1 && !isLoose(ls[i].unit) ? ls.map((l, k) => (k === i ? { ...l, qty: l.qty - 1 } : l)) : ls.filter((_, k) => k !== i);
    });
  }
  const qty = (i: number, d: number) => setLines((ls) => ls.flatMap((l, k) => (k !== i ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.round((l.qty + d) * 1000) / 1000 }])));
  const setQtyAt = (i: number, v: number) => setLines((ls) => ls.flatMap((l, k) => (k !== i ? [l] : v > 0 ? [{ ...l, qty: Math.round(v * 1000) / 1000 }] : [])));
  const remove = (i: number) => setLines((ls) => ls.filter((_, k) => k !== i));

  /** Enter in the search box: exact barcode / code adds the item straight away (barcode scanners type + Enter). */
  function enter() {
    const t = q.trim();
    if (!t) return;
    const hit = available.find((i) => (i.barcode && i.barcode === t) || (i.code && i.code.toLowerCase() === t.toLowerCase())) ?? (filtered.length === 1 ? filtered[0] : null);
    if (hit) {
      tap(hit);
      setQ("");
    } else toast.error("No product with that code");
  }

  function addCustom() {
    const price = Number(custom.price);
    if (!custom.name.trim() || !(price > 0)) return toast.error("Enter a name and price");
    add({ item_id: null, name: custom.name.trim(), price, qty: 1 });
    setCustom({ name: "", price: "" });
  }

  function hold() {
    if (!lines.length) return;
    const name = prompt("Name for this held bill (e.g. table or customer)", `Bill ${held.length + 1}`);
    if (name === null) return;
    saveHeld([...held, { id: String(Date.now()), name: name || `Bill ${held.length + 1}`, lines, at: new Date().toISOString() }]);
    setLines([]);
    setSheet(false);
    toast.success("Bill held. Pick it up any time from Held bills.");
  }
  function resume(h: Held) {
    if (lines.length && !confirm("Replace the current bill with the held one? (Hold the current one first to keep it.)")) return;
    setLines(h.lines);
    saveHeld(held.filter((x) => x.id !== h.id));
  }

  function saved(bills: Invoice[]) {
    setLines([]);
    setSheet(false);
    const inv = bills[0];
    setLast(inv);
    display({ type: "paid", store: store.name, total: inv.total });
    setDone(inv);
  }

  const linesPanel = (
    <div data-testid="bill-panel">
      <div className="hidden items-center justify-between xl:flex">
        <h2 className="font-display text-lg font-bold">Current bill</h2>
        <div className="flex gap-3">
          {lines.length > 0 && <button onClick={hold} className="text-xs font-semibold text-zpurple hover:underline" data-testid="hold-bill">Hold</button>}
          {lines.length > 0 && <button onClick={() => setLines([])} className="text-xs font-semibold text-red-500 hover:underline">Clear all</button>}
        </div>
      </div>
      <div className="mt-3 space-y-2 xl:max-h-72 xl:overflow-y-auto">
        <AnimatePresence initial={false}>
          {lines.map((l, i) => (
            <motion.div key={l.item_id ? `${lineKey(l)}-${i}` : `c-${i}-${l.name}`} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="flex items-center gap-2 rounded-2xl bg-mist/70 p-2" data-testid="bill-line">
              <div className="min-w-0 flex-1 pl-1">
                <p className="text-sm font-semibold leading-snug">{l.name}</p>
                {(l.addons?.length || l.note) && <p className="truncate text-[11px] text-ink/45">{[l.addons?.map((a) => a.name).join(", "), l.note].filter(Boolean).join(" · ")}</p>}
                <p className="text-xs text-ink/50">{inr(l.price)} × {qtyLabel(l)} = <b className="text-ink/80">{inr(l.price * l.qty)}</b></p>
              </div>
              {isLoose(l.unit) ? (
                <button onClick={() => setEditQty(i)} className="flex h-10 items-center gap-1 rounded-xl bg-white px-3 text-sm font-bold shadow-sm ring-1 ring-ink/5" data-testid="line-weight">{qtyLabel(l)} <Pencil className="size-3" /></button>
              ) : (
                <div className="flex items-center rounded-xl bg-white shadow-sm ring-1 ring-ink/5">
                  <button className="grid size-10 place-items-center rounded-l-xl text-ink/70 active:bg-mist" onClick={() => qty(i, -1)} aria-label="One less" data-testid="line-minus"><Minus className="size-4" /></button>
                  <button className="w-7 text-center text-base font-extrabold tabular-nums" onClick={() => setEditQty(i)} aria-label="Type quantity">{l.qty}</button>
                  <button className="grid size-10 place-items-center rounded-r-xl text-zpurple active:bg-mist" onClick={() => qty(i, 1)} aria-label="One more" data-testid="line-plus"><Plus className="size-4" /></button>
                </div>
              )}
              <button onClick={() => remove(i)} className="grid size-10 place-items-center rounded-xl text-ink/35 active:bg-red-50 hover:text-red-500" aria-label={`Remove ${l.name}`} data-testid="line-remove"><Trash2 className="size-4" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
        {lines.length === 0 && <p className="rounded-2xl border-2 border-dashed border-ink/10 py-10 text-center text-sm text-ink/40">Tap a product, scan a barcode or type an item</p>}
      </div>
      {lines.length > 0 && (
        <div className="mt-2 flex gap-4 xl:hidden">
          <button onClick={() => setLines([])} className="text-xs font-semibold text-red-500" data-testid="bill-clear">Clear all</button>
          <button onClick={hold} className="text-xs font-semibold text-zpurple">Hold bill</button>
        </div>
      )}
      <div className="mt-4">
        <CheckoutPanel store={store} lines={lines} ctx={{ type: "takeaway" }} pickType onSaved={saved} onTotal={onTotal} />
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Quick Bill"
        subtitle="Tap products, scan a barcode or type a code. GST, discounts and payments are worked out for you."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/dashboard/display" target="_blank"><Button variant="outline" size="sm"><MonitorSmartphone className="size-3.5" /> Customer display</Button></Link>
            <Link href="/dashboard/bills"><Button variant="outline" size="sm"><FileText className="size-3.5" /> All bills</Button></Link>
            <PrinterChip stations={s.stations} />
          </div>
        }
      />

      {happy && (
        <div className="mb-4 rounded-2xl bg-purple-50 px-3 py-2 text-sm font-semibold text-zpurple ring-1 ring-zpurple/20" data-testid="happy-pos">
          🎉 {happy.name} on: {happy.pct}% off{happy.cats.length ? " selected categories" : ""} till {fmt(happy.to)}. Tiles show the normal price; the bill takes the discount.
        </div>
      )}

      {(!online || pending > 0) && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 ring-1 ring-amber-200" data-testid="offline-banner">
          <CloudOff className="size-4" />
          {!online ? "No internet. Keep billing: bills are saved on this device." : ""} {pending > 0 ? `${pending} bill${pending > 1 ? "s" : ""} waiting to upload.` : ""}
        </div>
      )}

      {held.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="held-bills">
          <span className="flex items-center gap-1 text-xs font-bold text-ink/50"><PauseCircle className="size-4" /> Held</span>
          {held.map((h) => (
            <span key={h.id} className="flex items-center gap-1 rounded-full bg-white py-1 pl-3 pr-1 text-xs font-semibold ring-1 ring-ink/10">
              <button onClick={() => resume(h)}>{h.name} · {h.lines.length} item{h.lines.length > 1 ? "s" : ""}</button>
              <button onClick={() => saveHeld(held.filter((x) => x.id !== h.id))} className="rounded-full p-0.5 text-ink/35 hover:text-red-500" aria-label="Delete held bill"><X className="size-3.5" /></button>
            </span>
          ))}
        </div>
      )}

      {last && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-200" data-testid="last-bill">
          <span className="min-w-0 flex-1 truncate font-semibold text-emerald-800">{last.pending ? "Bill saved offline" : `Bill #${last.number} saved`} · {inr(last.total)}</span>
          <button onClick={() => setDone(last)} className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">Send / print</button>
          <button onClick={() => setLast(null)} className="p-1 text-emerald-700/60" aria-label="Hide"><X className="size-4" /></button>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="min-w-0 space-y-4">
          <div className="sticky top-16 z-10 -mx-4 space-y-2 bg-mist/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8 xl:static xl:mx-0 xl:bg-transparent xl:p-0 xl:backdrop-blur-none">
            <div className="relative flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
                <Input className="h-11 pl-9 pr-9" placeholder="Search, short code or barcode… (Enter adds)" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), enter())} data-testid="bill-search" autoComplete="off" />
                {q && <button onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink/40" aria-label="Clear search"><X className="size-4" /></button>}
              </div>
              <Button variant="outline" className="h-11 shrink-0 px-3" onClick={() => setScan(true)} aria-label="Scan barcode with camera" data-testid="scan-open"><Barcode className="size-4" /></Button>
            </div>
            {usedCats.length > 1 && !q && (
              <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" data-testid="bill-cats">
                {[{ id: "all", name: "All" }, ...usedCats].map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition", cat === c.id ? "bg-ink text-white" : "bg-white text-ink/65 ring-1 ring-ink/10")}>{c.name}</button>
                ))}
              </div>
            )}
          </div>

          <form className="flex gap-2 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-ink/5" onSubmit={(e) => { e.preventDefault(); addCustom(); }} data-testid="custom-form">
            <Input className="min-w-0 flex-1 border-0 bg-mist/60" placeholder="Other item (type name)" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
            <Input className="w-24 border-0 bg-mist/60" type="number" inputMode="decimal" min="0" step="0.01" placeholder="₹ Price" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} />
            <Button type="submit" className="shrink-0 px-3" aria-label="Add item"><Plus className="size-4" /><span className="hidden sm:inline">Add</span></Button>
          </form>

          {filtered.length === 0 ? (
            <p className="rounded-2xl bg-white py-12 text-center text-sm text-ink/45">{available.length ? "No matches" : "No products yet. Add them in Menu & products, or type any item above."}</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 xl:grid-cols-4" data-testid="bill-products">
              {filtered.map((it) => {
                const c = inBill.get(it.id) ?? 0;
                const photo = itemPhoto(it);
                const low = it.track_stock && Number(it.stock ?? 0) <= Number(it.low_stock ?? 0);
                return (
                  <div key={it.id} className={cn("relative overflow-hidden rounded-2xl bg-white shadow-sm ring-1 transition", c ? "ring-2 ring-zpurple" : "ring-ink/5")}>
                    <motion.button whileTap={{ scale: 0.94 }} onClick={() => tap(it)} className="block w-full p-2 text-left" data-testid="bill-product">
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photo} alt="" loading="lazy" className="mb-1.5 h-14 w-full rounded-xl object-cover sm:h-16" />
                      ) : (
                        <span className="mb-1.5 grid h-14 place-items-center rounded-xl bg-zpink-50 text-2xl sm:h-16 sm:text-3xl">{itemEmoji(it.name)}</span>
                      )}
                      <p className="line-clamp-2 min-h-[2.1rem] text-xs font-semibold leading-tight sm:text-sm">{it.name}</p>
                      <p className="mt-0.5 flex items-center justify-between gap-1 text-xs font-bold text-zpurple sm:text-sm">
                        <span>{priceLabel(it)}{isLoose(it.unit) ? `/${it.unit}` : ""}</span>
                        {it.code && <span className="rounded bg-mist px-1 text-[10px] font-semibold text-ink/45">{it.code}</span>}
                      </p>
                      {it.track_stock && <span className={cn("absolute right-1.5 top-1.5 rounded-full px-1.5 text-[10px] font-bold", low ? "bg-red-500 text-white" : "bg-white/90 text-ink/60")}>{Number(it.stock ?? 0)} left</span>}
                    </motion.button>
                    {c > 0 && !isLoose(it.unit) && (
                      <div className="flex items-center justify-between border-t border-zpurple/15 bg-zpink-50">
                        <button onClick={() => takeOne(it)} className="grid h-9 flex-1 place-items-center text-zpurple active:bg-zpurple/10" aria-label={`One less ${it.name}`} data-testid="tile-minus"><Minus className="size-4" /></button>
                        <span className="min-w-6 text-center text-sm font-extrabold text-zpurple" data-testid="tile-qty">{c}</span>
                        <button onClick={() => tap(it)} className="grid h-9 flex-1 place-items-center text-zpurple active:bg-zpurple/10" aria-label={`One more ${it.name}`}><Plus className="size-4" /></button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <Card className="hidden h-fit xl:sticky xl:top-24 xl:block">{linesPanel}</Card>
      </div>

      {n > 0 && !sheet && (
        <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 lg:bottom-4 lg:left-[17rem] xl:hidden">
          <button onClick={() => setSheet(true)} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl" data-testid="bill-bar">
            <span className="text-left">
              <span className="block text-[11px] font-semibold text-white/60">{lines.length} item{lines.length > 1 ? "s" : ""}</span>
              <span className="block text-lg font-extrabold leading-tight">{inr(total || lines.reduce((a, l) => a + l.price * l.qty, 0))}</span>
            </span>
            <span className="flex items-center gap-1 rounded-xl bg-brand px-4 py-2 text-sm font-bold">View bill <ChevronUp className="size-4" /></span>
          </button>
        </div>
      )}

      <AnimatePresence>
        {sheet && (
          <motion.div className="fixed inset-0 z-50 xl:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-ink/40" onClick={() => setSheet(false)} />
            <motion.div role="dialog" aria-modal="true" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }} className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92vh] max-w-xl flex-col rounded-t-3xl bg-white shadow-2xl" data-testid="bill-sheet">
              <div className="flex shrink-0 items-center justify-between px-5 pb-1 pt-3">
                <h2 className="mt-2 font-display text-lg font-bold">Bill · {lines.length} item{lines.length === 1 ? "" : "s"}</h2>
                <button onClick={() => setSheet(false)} className="mt-2 rounded-lg p-1.5 text-ink/50" aria-label="Close"><X className="size-5" /></button>
              </div>
              <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{linesPanel}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The panel is rendered twice (desktop card + phone sheet); only one is visible. */}
      <ItemPicker item={pick} onClose={() => setPick(null)} onAdd={add} settings={store.settings ?? {}} />

      <Modal open={editQty !== null} onClose={() => setEditQty(null)} title="Quantity">
        {editQty !== null && lines[editQty] && (
          <form onSubmit={(e) => { e.preventDefault(); const v = Number(new FormData(e.currentTarget).get("q")); setQtyAt(editQty, v); setEditQty(null); }} className="space-y-3">
            <p className="text-sm font-semibold">{lines[editQty].name}</p>
            <Input name="q" autoFocus type="number" inputMode="decimal" step="0.001" min="0" defaultValue={lines[editQty].qty} />
            <p className="text-xs text-ink/50">{isLoose(lines[editQty].unit) ? `In ${lines[editQty].unit}. ` : ""}0 removes the item.</p>
            <Button type="submit" className="w-full">Set quantity</Button>
          </form>
        )}
      </Modal>

      <ScanModal open={scan} onClose={() => setScan(false)} onCode={(code) => {
        const hit = all.find((i) => i.barcode === code || i.code === code);
        if (hit) { tap(hit); toast.success(`${hit.name} added`); }
        else toast.error(`No product with barcode ${code}`);
      }} />

      <Modal open={!!done} onClose={() => setDone(null)} title={done ? (done.pending ? "Bill saved on this device" : `Bill #${done.number} saved ✓`) : ""}>
        {done && <Receipt store={store} invoice={done} />}
      </Modal>
    </div>
  );
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Camera barcode scanner (Chrome / Android). USB / Bluetooth scanners just type into the search box. */
function ScanModal({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  });
  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let stop = false;
    let lastCode = "";
    (async () => {
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      if (!BD) return setErr("This browser can't scan with the camera. Use Chrome on Android, or a USB / Bluetooth barcode scanner (it types into the search box).");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const det = new BD({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
        while (!stop) {
          const found = await det.detect(video.current).catch(() => []);
          const code = found[0]?.rawValue;
          if (code && code !== lastCode) {
            lastCode = code;
            cb.current(code);
            if (navigator.vibrate) navigator.vibrate(60);
            setTimeout(() => (lastCode = ""), 1500);
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setErr("Couldn't open the camera. Allow camera access and try again.");
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
      setErr("");
    };
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Scan barcode">
      {err ? <p className="text-sm text-ink/60">{err}</p> : (
        <div>
          <video ref={video} className="aspect-video w-full rounded-2xl bg-ink object-cover" muted playsInline />
          <p className="mt-2 text-center text-xs text-ink/50">Point the camera at the barcode. Each scan adds one. <Badge tone="gray">Keeps scanning</Badge></p>
        </div>
      )}
    </Modal>
  );
}
