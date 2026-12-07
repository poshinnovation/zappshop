"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Banknote, ChevronUp, CreditCard, Minus, Plus, Printer, Receipt as ReceiptIcon, Search, Smartphone, Trash2, UserRound, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { printBill, PrinterChip, useBluetooth } from "@/components/Printer";
import { Receipt, systemPrint } from "@/components/Receipt";
import { Badge, Button, Card, errMsg, Input, Modal, PageHeader, toast } from "@/components/ui";
import { connectPrinter } from "@/lib/bt-printer";
import { createInvoice, listCategories, listInvoices, listItems } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { Invoice, Item, Line, PaymentMode, Store } from "@/lib/types";
import { cn, inr, lineFor, lineKey, priceLabel, totals, variantsOf } from "@/lib/utils";
import { itemEmoji } from "@/components/store/emoji";
import { itemPhoto } from "@/components/store/photos";

const PAY: [PaymentMode, typeof Banknote, string][] = [["cash", Banknote, "Cash"], ["upi", Smartphone, "UPI"], ["card", CreditCard, "Card"]];
const count = (ls: Line[]) => ls.reduce((n, l) => n + l.qty, 0);

export default function BillingPage() {
  const { store } = useStore();
  const items = useAsync(() => listItems(store.id), [store.id]);
  const cats = useAsync(() => listCategories(store.id), [store.id]);
  const invoices = useAsync(() => listInvoices(store.id), [store.id]);
  const bt = useBluetooth();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [lines, setLines] = useState<Line[]>([]);
  const [custom, setCustom] = useState({ name: "", price: "" });
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [discount, setDiscount] = useState("");
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [saving, setSaving] = useState<"" | "save" | "print">("");
  const [done, setDone] = useState<Invoice | null>(null);
  const [last, setLast] = useState<Invoice | null>(null);
  const [sizeFor, setSizeFor] = useState<Item | null>(null);
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState<"new" | "bills">("new");
  const today = useMemo(() => (invoices.data ?? []).filter((i) => new Date(i.created_at).getTime() >= dayStart(0)), [invoices.data]);

  const available = useMemo(() => (items.data ?? []).filter((i) => i.available), [items.data]);
  const usedCats = useMemo(() => (cats.data ?? []).filter((c) => available.some((i) => i.category_id === c.id)), [cats.data, available]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return available.filter((i) => (s ? i.name.toLowerCase().includes(s) : cat === "all" || i.category_id === cat));
  }, [available, q, cat]);
  const inBill = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) if (l.item_id) m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.qty);
    return m;
  }, [lines]);
  const t = totals(lines, store.tax_rate, Number(discount) || 0);
  const n = count(lines);

  function add(line: Line) {
    setLines((ls) => {
      const i = line.item_id ? ls.findIndex((l) => lineKey(l) === lineKey(line)) : -1;
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, line];
    });
  }
  function tap(it: Item) {
    const sizes = variantsOf(it);
    if (sizes.length > 1) setSizeFor(it);
    else add(lineFor(it, sizes[0]));
  }
  /** One less of this product (the last size added). */
  function takeOne(it: Item) {
    setLines((ls) => {
      let i = -1;
      ls.forEach((l, k) => l.item_id === it.id && (i = k));
      if (i < 0) return ls;
      return ls[i].qty > 1 ? ls.map((l, k) => (k === i ? { ...l, qty: l.qty - 1 } : l)) : ls.filter((_, k) => k !== i);
    });
  }
  /** + / − on a bill line; going below 1 removes it. */
  const qty = (i: number, d: number) => setLines((ls) => ls.flatMap((l, k) => (k !== i ? [l] : l.qty + d < 1 ? [] : [{ ...l, qty: l.qty + d }])));
  const remove = (i: number) => setLines((ls) => ls.filter((_, k) => k !== i));

  function addCustom() {
    const price = Number(custom.price);
    if (!custom.name.trim() || !(price > 0)) return toast.error("Enter a name and price");
    add({ item_id: null, name: custom.name.trim(), price, qty: 1 });
    setCustom({ name: "", price: "" });
  }

  async function save(andPrint: boolean) {
    if (!lines.length) return toast.error("Add at least one item");
    setSaving(andPrint ? "print" : "save");
    // Connect the printer first, while we still have the tap (the browser needs it to show the printer list).
    let print = andPrint && bt;
    if (print) {
      try {
        print = await connectPrinter();
      } catch (e) {
        toast.error(errMsg(e));
        print = false;
      }
    }
    try {
      const inv = await createInvoice({ storeId: store.id, taxRate: store.tax_rate, customerName: customer.name, customerPhone: customer.phone, lines, discount: Number(discount) || 0, paymentMode: mode });
      setLines([]);
      setCustomer({ name: "", phone: "" });
      setDiscount("");
      setMode("cash");
      setSheet(false);
      setLast(inv);
      invoices.reload();
      if (print) {
        await printBill(store, inv, { fallback: () => setDone(inv) });
      } else setDone(inv); // show the bill to send / print
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving("");
    }
  }

  const panel = (
    <BillPanel
      store={store}
      lines={lines}
      qty={qty}
      remove={remove}
      clear={() => setLines([])}
      customer={customer}
      setCustomer={setCustomer}
      discount={discount}
      setDiscount={setDiscount}
      mode={mode}
      setMode={setMode}
      t={t}
      bt={bt}
      saving={saving}
      save={save}
    />
  );

  return (
    <div>
      <PageHeader title="Quick Bill" subtitle="Tap products to add. Or type any item and price." actions={<PrinterChip />} />

      {/* New bill / bills made — one tap, no scrolling */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-ink/5 sm:inline-grid sm:min-w-[26rem]" role="tablist" data-testid="bill-tabs">
        <button role="tab" aria-selected={tab === "new"} onClick={() => setTab("new")} className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold transition", tab === "new" ? "bg-ink text-white shadow" : "text-ink/60")} data-testid="tab-new">
          <Plus className="size-4" /> New bill{n > 0 && tab !== "new" ? ` (${n})` : ""}
        </button>
        <button role="tab" aria-selected={tab === "bills"} onClick={() => setTab("bills")} className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold transition", tab === "bills" ? "bg-ink text-white shadow" : "text-ink/60")} data-testid="tab-bills">
          <ReceiptIcon className="size-4" /> Today&apos;s bills
          <span className={cn("rounded-full px-1.5 text-xs", tab === "bills" ? "bg-white/20" : "bg-zpink-50 text-zpurple")}>{today.length}</span>
        </button>
      </div>

      {last && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-200" data-testid="last-bill">
          <span className="min-w-0 flex-1 truncate font-semibold text-emerald-800">Bill #{last.number} saved · {inr(last.total)}</span>
          <button onClick={() => setDone(last)} className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">Send / print</button>
          <button onClick={() => setLast(null)} className="p-1 text-emerald-700/60" aria-label="Hide"><X className="size-4" /></button>
        </div>
      )}

      {tab === "bills" && <BillsView store={store} invoices={invoices.data ?? []} loading={invoices.loading} open={setDone} />}

      <div className={cn("grid gap-6 xl:grid-cols-[1fr_400px]", tab !== "new" && "hidden")}>
        <div className="min-w-0 space-y-4">
          {/* Search + categories stay on top while scrolling */}
          <div className="sticky top-16 z-10 -mx-4 space-y-2 bg-mist/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8 xl:static xl:mx-0 xl:bg-transparent xl:p-0 xl:backdrop-blur-none">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
              <Input className="h-11 pl-9 pr-9" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="bill-search" />
              {q && (
                <button onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink/40" aria-label="Clear search"><X className="size-4" /></button>
              )}
            </div>
            {usedCats.length > 1 && !q && (
              <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" data-testid="bill-cats">
                {[{ id: "all", name: "All" }, ...usedCats].map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCat(c.id)}
                    className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition", cat === c.id ? "bg-ink text-white" : "bg-white text-ink/65 ring-1 ring-ink/10")}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Any item, typed in */}
          <form
            className="flex gap-2 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-ink/5"
            onSubmit={(e) => {
              e.preventDefault();
              addCustom();
            }}
            data-testid="custom-form"
          >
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
                      <p className="mt-0.5 text-xs font-bold text-zpurple sm:text-sm">{priceLabel(it)}</p>
                    </motion.button>
                    {c > 0 && (
                      <div className="flex items-center justify-between border-t border-zpurple/15 bg-zpink-50">
                        <button onClick={() => takeOne(it)} className="grid h-9 flex-1 place-items-center text-zpurple active:bg-zpurple/10" aria-label={`One less ${it.name}`} data-testid="tile-minus">
                          <Minus className="size-4" />
                        </button>
                        <span className="min-w-6 text-center text-sm font-extrabold text-zpurple" data-testid="tile-qty">{c}</span>
                        <button onClick={() => tap(it)} className="grid h-9 flex-1 place-items-center text-zpurple active:bg-zpurple/10" aria-label={`One more ${it.name}`}>
                          <Plus className="size-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Computer: bill on the right */}
        <Card className="hidden h-fit xl:sticky xl:top-24 xl:block">{panel}</Card>
      </div>

      {/* Phone / tablet: bar at the bottom opens the bill */}
      {n > 0 && !sheet && (
        <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 lg:bottom-4 lg:left-[17rem] xl:hidden">
          <button onClick={() => { setTab("new"); setSheet(true); }} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl" data-testid="bill-bar">
            <span className="text-left">
              <span className="block text-[11px] font-semibold text-white/60">{n} item{n > 1 ? "s" : ""}</span>
              <span className="block text-lg font-extrabold leading-tight">{inr(t.total)}</span>
            </span>
            <span className="flex items-center gap-1 rounded-xl bg-brand px-4 py-2 text-sm font-bold">View bill <ChevronUp className="size-4" /></span>
          </button>
        </div>
      )}

      <AnimatePresence>
        {sheet && (
          <motion.div className="fixed inset-0 z-50 xl:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-ink/40" onClick={() => setSheet(false)} />
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => info.offset.y > 120 && setSheet(false)}
              className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92vh] max-w-xl flex-col rounded-t-3xl bg-white shadow-2xl"
              data-testid="bill-sheet"
            >
              <div className="flex shrink-0 cursor-grab items-center justify-between px-5 pb-1 pt-3">
                <span className="absolute left-1/2 top-2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-ink/15" />
                <h2 className="mt-2 font-display text-lg font-bold">Bill · {n} item{n === 1 ? "" : "s"}</h2>
                <button onClick={() => setSheet(false)} className="mt-2 rounded-lg p-1.5 text-ink/50" aria-label="Close"><X className="size-5" /></button>
              </div>
              <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onPointerDownCapture={(e) => e.stopPropagation()}>
                {panel}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      <Modal open={!!sizeFor} onClose={() => setSizeFor(null)} title={sizeFor ? `${sizeFor.name}: choose size` : ""}>
        {sizeFor && (
          <div className="grid grid-cols-2 gap-2" data-testid="bill-size-picker">
            {variantsOf(sizeFor).map((v) => (
              <button
                key={v.name}
                onClick={() => {
                  add(lineFor(sizeFor, v));
                  setSizeFor(null);
                }}
                className="rounded-2xl border border-ink/10 p-4 text-left transition hover:border-zpurple hover:bg-zpink-50"
              >
                <p className="font-semibold">{v.name}</p>
                <p className="font-bold text-zpurple">{inr(v.price)}</p>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={!!done} onClose={() => setDone(null)} title={done ? `Bill #${done.number} saved ✓` : ""}>
        {done && <Receipt store={store} invoice={done} />}
      </Modal>
    </div>
  );
}

type PanelProps = {
  store: Store;
  lines: Line[];
  qty: (i: number, d: number) => void;
  remove: (i: number) => void;
  clear: () => void;
  customer: { name: string; phone: string };
  setCustomer: (c: { name: string; phone: string }) => void;
  discount: string;
  setDiscount: (d: string) => void;
  mode: PaymentMode;
  setMode: (m: PaymentMode) => void;
  t: { subtotal: number; tax: number; total: number };
  bt: boolean;
  saving: "" | "save" | "print";
  save: (andPrint: boolean) => void;
};

/** The current bill: lines, customer, discount, payment and the save buttons. */
function BillPanel({ store, lines, qty, remove, clear, customer, setCustomer, discount, setDiscount, mode, setMode, t, bt, saving, save }: PanelProps) {
  const [showCustomer, setShowCustomer] = useState(false);
  return (
    <div data-testid="bill-panel">
      <div className="hidden items-center justify-between xl:flex">
        <h2 className="font-display text-lg font-bold">Current bill</h2>
        {lines.length > 0 && <button onClick={clear} className="text-xs font-semibold text-red-500 hover:underline">Clear all</button>}
      </div>

      <div className="mt-3 space-y-2 xl:max-h-80 xl:overflow-y-auto">
        <AnimatePresence initial={false}>
          {lines.map((l, i) => (
            <motion.div key={l.item_id ? lineKey(l) : `c-${i}-${l.name}`} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="flex items-center gap-2 rounded-2xl bg-mist/70 p-2" data-testid="bill-line">
              <div className="min-w-0 flex-1 pl-1">
                <p className="text-sm font-semibold leading-snug">{l.name}</p>
                <p className="text-xs text-ink/50">{inr(l.price)} × {l.qty} = <b className="text-ink/80">{inr(l.price * l.qty)}</b></p>
              </div>
              <div className="flex items-center rounded-xl bg-white shadow-sm ring-1 ring-ink/5">
                <button className="grid size-10 place-items-center rounded-l-xl text-ink/70 active:bg-mist" onClick={() => qty(i, -1)} aria-label="One less" data-testid="line-minus">
                  <Minus className="size-4" />
                </button>
                <span className="w-7 text-center text-base font-extrabold tabular-nums">{l.qty}</span>
                <button className="grid size-10 place-items-center rounded-r-xl text-zpurple active:bg-mist" onClick={() => qty(i, 1)} aria-label="One more" data-testid="line-plus">
                  <Plus className="size-4" />
                </button>
              </div>
              <button onClick={() => remove(i)} className="grid size-10 place-items-center rounded-xl text-ink/35 active:bg-red-50 hover:text-red-500" aria-label={`Remove ${l.name}`} data-testid="line-remove">
                <Trash2 className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        {lines.length === 0 && <p className="rounded-2xl border-2 border-dashed border-ink/10 py-10 text-center text-sm text-ink/40">Tap a product or type an item</p>}
      </div>
      {lines.length > 0 && (
        <button onClick={clear} className="mt-2 text-xs font-semibold text-red-500 xl:hidden" data-testid="bill-clear">Clear all</button>
      )}

      <div className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between text-ink/60"><span>Subtotal</span><span className="tabular-nums">{inr(t.subtotal)}</span></div>
        <div className="flex items-center justify-between text-ink/60">
          <span>Discount (₹)</span>
          <Input className="h-9 w-24 text-right" type="number" inputMode="decimal" min="0" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} data-testid="bill-discount" />
        </div>
        {store.tax_rate > 0 && <div className="flex justify-between text-ink/60"><span>Tax ({store.tax_rate}%)</span><span className="tabular-nums">{inr(t.tax)}</span></div>}
        <div className="flex justify-between border-t border-ink/5 pt-2 font-display text-2xl font-bold"><span>Total</span><span className="text-gradient tabular-nums">{inr(t.total)}</span></div>
      </div>

      {showCustomer || customer.name || customer.phone ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Input placeholder="Customer name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
          <Input type="tel" inputMode="tel" placeholder="WhatsApp no." value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
        </div>
      ) : (
        <button onClick={() => setShowCustomer(true)} className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-zpurple" data-testid="add-customer">
          <UserRound className="size-3.5" /> Add customer name / number (optional)
        </button>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        {PAY.map(([id, Icon, label]) => (
          <button key={id} onClick={() => setMode(id)} className={cn("flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-semibold transition", mode === id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")} data-testid={`pay-${id}`}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {bt ? (
        <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
          <Button size="lg" className="w-full" onClick={() => save(true)} loading={saving === "print"} disabled={!!saving || !lines.length} data-testid="save-print">
            <Printer className="size-4" /> Save & print · {inr(t.total)}
          </Button>
          <Button size="lg" variant="secondary" onClick={() => save(false)} loading={saving === "save"} disabled={!!saving || !lines.length} data-testid="save-bill">
            Save
          </Button>
        </div>
      ) : (
        <Button size="lg" className="mt-4 w-full" onClick={() => save(false)} loading={saving === "save"} disabled={!!saving || !lines.length} data-testid="save-bill">
          <ReceiptIcon className="size-4" /> Save bill · {inr(t.total)}
        </Button>
      )}
    </div>
  );
}

/** Start of a day in local time: 0 = today, 1 = yesterday… */
function dayStart(daysAgo: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.getTime();
}

const RANGES = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "all", label: "All" },
] as const;
type Range = (typeof RANGES)[number]["id"];

function inRange(iso: string, r: Range) {
  const t = new Date(iso).getTime();
  if (r === "today") return t >= dayStart(0);
  if (r === "yesterday") return t >= dayStart(1) && t < dayStart(0);
  if (r === "week") return t >= dayStart(6);
  return true;
}

/** Bills already made: today's by default, with the day's total and cash / UPI / card split. */
function BillsView({ store, invoices, loading, open }: { store: Store; invoices: Invoice[]; loading: boolean; open: (inv: Invoice) => void }) {
  const [range, setRange] = useState<Range>("today");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  async function reprint(inv: Invoice) {
    setBusy(inv.id);
    try {
      await printBill(store, inv, { fallback: () => systemPrint(store, inv, false) });
    } finally {
      setBusy("");
    }
  }
  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^#/, "");
    return invoices.filter(
      (i) =>
        inRange(i.created_at, range) &&
        (!s || String(i.number).includes(s) || i.customer_name?.toLowerCase().includes(s) || i.customer_phone?.includes(s) || i.lines.some((l) => l.name.toLowerCase().includes(s))),
    );
  }, [invoices, range, q]);
  const sum = (m?: PaymentMode) => list.filter((i) => !m || i.payment_mode === m).reduce((a, i) => a + i.total, 0);
  // Group by day (for "Last 7 days" / "All").
  const groups = useMemo(() => {
    const g: { day: string; bills: Invoice[]; total: number }[] = [];
    for (const inv of list) {
      const day = new Date(inv.created_at).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      const last = g[g.length - 1];
      if (last?.day === day) { last.bills.push(inv); last.total += inv.total; }
      else g.push({ day, bills: [inv], total: inv.total });
    }
    return g;
  }, [list]);
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const label = RANGES.find((r) => r.id === range)!.label;

  return (
    <div className="space-y-4" data-testid="bills-view">
      <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {RANGES.map((r) => (
          <button key={r.id} onClick={() => setRange(r.id)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition", range === r.id ? "bg-ink text-white" : "bg-white text-ink/65 ring-1 ring-ink/10")} data-testid={`range-${r.id}`}>
            {r.label}
          </button>
        ))}
      </div>

      {/* The day's money at a glance */}
      <div className="rounded-3xl bg-gradient-to-br from-zpurple to-fuchsia-600 p-4 text-white shadow-lg shadow-zpurple/20 sm:p-5" data-testid="bills-summary">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-white/70">{label} · {list.length} bill{list.length === 1 ? "" : "s"}</p>
            <p className="font-display text-3xl font-bold tabular-nums">{inr(sum())}</p>
          </div>
          <ReceiptIcon className="size-8 text-white/30" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {PAY.map(([id, Icon, name]) => (
            <div key={id} className="rounded-xl bg-white/15 px-1 py-2">
              <p className="flex items-center justify-center gap-1 text-[11px] font-semibold text-white/75"><Icon className="size-3.5" /> {name}</p>
              <p className="text-sm font-bold tabular-nums">{inr(sum(id))}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
        <Input className="h-11 pl-9" placeholder="Find a bill: number, customer or item" value={q} onChange={(e) => setQ(e.target.value)} data-testid="bills-search" />
      </div>

      {loading && !invoices.length ? (
        <p className="py-10 text-center text-sm text-ink/45">Loading…</p>
      ) : list.length === 0 ? (
        <p className="rounded-2xl bg-white py-12 text-center text-sm text-ink/45">{q ? "No bill matches" : `No bills ${range === "today" ? "yet today" : range === "yesterday" ? "yesterday" : "here"}`}</p>
      ) : (
        groups.map((g) => (
          <div key={g.day} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-ink/5">
            {range !== "today" && range !== "yesterday" && (
              <div className="flex justify-between border-b border-ink/5 bg-mist/60 px-4 py-2 text-xs font-bold text-ink/60">
                <span>{g.day}</span>
                <span className="tabular-nums">{g.bills.length} · {inr(g.total)}</span>
              </div>
            )}
            <div className="divide-y divide-ink/5" data-testid="recent-list">
              {g.bills.map((inv) => (
                <div key={inv.id} className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
                  <button onClick={() => open(inv)} className="min-w-0 flex-1 text-left" data-testid="bill-row">
                    <p className="flex items-center gap-2 text-sm font-bold">
                      <span>#{inv.number}</span>
                      <span className="tabular-nums">{inr(inv.total)}</span>
                      <Badge tone={inv.payment_mode === "upi" ? "purple" : inv.payment_mode === "card" ? "blue" : "green"}>{inv.payment_mode}</Badge>
                      <span className="ml-auto text-xs font-medium text-ink/45">{time(inv.created_at)}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink/50">
                      {inv.customer_name ? `${inv.customer_name} · ` : ""}
                      {inv.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}
                    </p>
                  </button>
                  <button onClick={() => reprint(inv)} disabled={busy === inv.id} className="grid size-10 shrink-0 place-items-center rounded-xl bg-mist text-ink/70 hover:bg-zpink-50 hover:text-zpurple disabled:opacity-50" aria-label={`Print bill ${inv.number}`} data-testid="reprint">
                    <Printer className={cn("size-4", busy === inv.id && "animate-pulse")} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
