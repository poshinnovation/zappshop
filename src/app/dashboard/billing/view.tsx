"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Banknote, CreditCard, Minus, Plus, Receipt as ReceiptIcon, Search, Smartphone, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { Receipt } from "@/components/Receipt";
import { Badge, Button, Card, errMsg, Input, Modal, PageHeader, toast } from "@/components/ui";
import { createInvoice, listInvoices, listItems } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { Invoice, Item, Line, PaymentMode } from "@/lib/types";
import { cn, inr, lineFor, lineKey, priceLabel, totals, variantsOf } from "@/lib/utils";
import { itemEmoji } from "@/components/store/emoji";
import { itemPhoto } from "@/components/store/photos";

export default function BillingPage() {
  const { store } = useStore();
  const items = useAsync(() => listItems(store.id), [store.id]);
  const invoices = useAsync(() => listInvoices(store.id), [store.id]);
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [custom, setCustom] = useState({ name: "", price: "" });
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [discount, setDiscount] = useState("");
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Invoice | null>(null);
  const [sizeFor, setSizeFor] = useState<Item | null>(null);

  const filtered = useMemo(() => (items.data ?? []).filter((i) => i.available && i.name.toLowerCase().includes(q.toLowerCase())), [items.data, q]);
  const t = totals(lines, store.tax_rate, Number(discount) || 0);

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
  const qty = (i: number, d: number) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, qty: Math.max(1, l.qty + d) } : l)));

  async function save() {
    if (!lines.length) return toast.error("Add at least one item");
    setSaving(true);
    try {
      const inv = await createInvoice({ storeId: store.id, taxRate: store.tax_rate, customerName: customer.name, customerPhone: customer.phone, lines, discount: Number(discount) || 0, paymentMode: mode });
      setDone(inv);
      setLines([]);
      setCustomer({ name: "", phone: "" });
      setDiscount("");
      invoices.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader title="Quick Bill" subtitle="Tap products, or type any item and price. No product list needed." />
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <Card>
            <p className="mb-3 text-sm font-bold">Add a custom item</p>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const price = Number(custom.price);
                if (!custom.name || !(price > 0)) return toast.error("Enter a name and price");
                add({ item_id: null, name: custom.name, price, qty: 1 });
                setCustom({ name: "", price: "" });
              }}
            >
              <Input className="min-w-40 flex-1" placeholder="Item or service name" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
              <Input className="w-28" type="number" min="0" step="0.01" placeholder="₹ Price" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} />
              <Button type="submit"><Plus className="size-4" /> Add</Button>
            </form>
          </Card>

          <Card>
            <div className="mb-4 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
                <Input className="pl-9" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            {filtered.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink/45">{items.data?.length ? "No matches" : "No products yet — add them in Menu & products, or use custom items above."}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {filtered.map((it) => (
                  <motion.button
                    key={it.id}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => tap(it)}
                    className="rounded-2xl border border-ink/5 bg-white p-3 text-left shadow-sm transition hover:border-zpurple-soft hover:shadow-lg hover:shadow-zpurple/10"
                  >
                    {itemPhoto(it) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={itemPhoto(it)!} alt="" loading="lazy" className="mb-2 h-16 w-full rounded-xl object-cover" />
                    ) : (
                      <span className="mb-2 grid h-16 place-items-center rounded-xl bg-zpink-50 text-3xl">{itemEmoji(it.name)}</span>
                    )}
                    <p className="truncate text-sm font-semibold">{it.name}</p>
                    <p className="text-sm font-bold text-zpurple">{priceLabel(it)}</p>
                  </motion.button>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card className="h-fit scroll-mt-20 xl:sticky xl:top-24">
          <span id="bill-panel" />
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Current bill</h2>
            {lines.length > 0 && (
              <button onClick={() => setLines([])} className="text-xs font-semibold text-red-500 hover:underline">Clear</button>
            )}
          </div>
          <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
            <AnimatePresence initial={false}>
              {lines.map((l, i) => (
                <motion.div key={`${l.name}-${i}`} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="flex items-center gap-2 rounded-xl bg-mist/70 p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{l.name}</p>
                    <p className="text-xs text-ink/50">{inr(l.price)} each</p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-white p-0.5">
                    <button className="rounded p-1 hover:bg-mist" onClick={() => qty(i, -1)}><Minus className="size-3" /></button>
                    <span className="w-6 text-center text-sm font-bold">{l.qty}</span>
                    <button className="rounded p-1 hover:bg-mist" onClick={() => qty(i, 1)}><Plus className="size-3" /></button>
                  </div>
                  <span className="w-16 text-right text-sm font-bold">{inr(l.price * l.qty)}</span>
                  <button onClick={() => setLines(lines.filter((_, k) => k !== i))} className="p-1 text-ink/30 hover:text-red-500"><Trash2 className="size-4" /></button>
                </motion.div>
              ))}
            </AnimatePresence>
            {lines.length === 0 && <p className="rounded-xl border-2 border-dashed border-ink/10 py-10 text-center text-sm text-ink/40">Tap a product or add a custom item</p>}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Input placeholder="Customer name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
            <Input placeholder="WhatsApp no." value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
          </div>

          <div className="mt-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-ink/60"><span>Subtotal</span><span>{inr(t.subtotal)}</span></div>
            <div className="flex items-center justify-between text-ink/60">
              <span>Discount</span>
              <Input className="h-8 w-24 text-right" type="number" min="0" placeholder="₹0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <div className="flex justify-between text-ink/60"><span>Tax ({store.tax_rate}%)</span><span>{inr(t.tax)}</span></div>
            <div className="flex justify-between border-t border-ink/5 pt-2 font-display text-2xl font-bold"><span>Total</span><span className="text-gradient">{inr(t.total)}</span></div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {([["cash", Banknote, "Cash"], ["upi", Smartphone, "UPI"], ["card", CreditCard, "Card"]] as const).map(([id, Icon, label]) => (
              <button key={id} onClick={() => setMode(id)} className={cn("flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition", mode === id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")}>
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <Button size="lg" className="mt-4 w-full" onClick={save} loading={saving}>
            <ReceiptIcon className="size-4" /> Save bill · {inr(t.total)}
          </Button>
        </Card>
      </div>

      {/* Phone: the bill is below the products, so keep a bar handy at the bottom */}
      {lines.length > 0 && (
        <div className="fixed inset-x-3 z-20 xl:hidden" style={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}>
          <button
            onClick={() => document.getElementById("bill-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="flex w-full items-center justify-between rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl"
            data-testid="bill-bar"
          >
            <span className="text-sm font-semibold">{lines.reduce((n, l) => n + l.qty, 0)} item{lines.reduce((n, l) => n + l.qty, 0) > 1 ? "s" : ""} · {inr(t.total)}</span>
            <span className="rounded-xl bg-brand px-3 py-1.5 text-sm font-bold">View & save ↓</span>
          </button>
        </div>
      )}

      <Card className="mt-6">
        <h2 className="mb-4 font-display text-lg font-bold">Recent bills</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink/45">
                <th className="pb-3">Bill</th><th className="pb-3">Date</th><th className="pb-3">Items</th><th className="pb-3">Payment</th><th className="pb-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {(invoices.data ?? []).slice(0, 15).map((inv) => (
                <tr key={inv.id} className="cursor-pointer hover:bg-zpink-50/50" onClick={() => setDone(inv)}>
                  <td className="py-3 font-semibold">#{inv.number}</td>
                  <td className="py-3 text-ink/55">{new Date(inv.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="max-w-xs truncate py-3 text-ink/55">{inv.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</td>
                  <td className="py-3"><Badge tone={inv.payment_mode === "upi" ? "purple" : inv.payment_mode === "card" ? "blue" : "green"}>{inv.payment_mode}</Badge></td>
                  <td className="py-3 text-right font-bold">{inr(inv.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {invoices.data?.length === 0 && <p className="py-8 text-center text-sm text-ink/45">No bills yet</p>}
        </div>
      </Card>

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
