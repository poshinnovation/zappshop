"use client";

import { ArrowLeft, Minus, Plus, Search, Send, ShoppingBag, StickyNote } from "lucide-react";
import { useMemo, useState } from "react";
import { ORDER_TYPES } from "@/components/pos/Checkout";
import { ItemPicker, needsPicker } from "@/components/pos/ItemPicker";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Input, PageHeader, Spinner, Textarea, toast } from "@/components/ui";
import { listCategories, listItems, listOrders, listTables, placeOrder } from "@/lib/api";
import { qtyLabel, settingsOf } from "@/lib/gst";
import { useAsync, useLive } from "@/lib/hooks";
import { cached } from "@/lib/offline";
import type { Item, Line, OrderType } from "@/lib/types";
import { cn, inr, lineFor, lineKey, spotFor, variantsOf } from "@/lib/utils";

/** Captain / waiter app: pick a table, add dishes, send to the kitchen. Billing happens at the counter. */
export default function CaptainPage() {
  const { store } = useStore();
  const noun = spotFor(store.business_type).Noun;
  const s = settingsOf(store);
  const items = useAsync(() => cached(store.id, "items", () => listItems(store.id)), [store.id]);
  const cats = useAsync(() => cached(store.id, "categories", () => listCategories(store.id)), [store.id]);
  const tables = useAsync(() => cached(store.id, "tables", () => listTables(store.id)), [store.id]);
  const orders = useAsync(() => listOrders(store.id), [store.id]);
  useLive(store.id, orders.reload);

  const [table, setTable] = useState<string | null>(null);
  const [type, setType] = useState<OrderType>("dine_in");
  const [cat, setCat] = useState<string>("");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [pick, setPick] = useState<Item | null>(null);
  const [note, setNote] = useState("");
  const [guest, setGuest] = useState({ name: "", phone: "", address: "" });
  const [sending, setSending] = useState(false);
  const [source, setSource] = useState("");

  const open = useMemo(() => {
    const m = new Map<string, number>();
    (orders.data ?? []).filter((o) => o.status !== "cancelled" && o.payment_status !== "paid" && o.table_label).forEach((o) => m.set(o.table_label!.toLowerCase(), (m.get(o.table_label!.toLowerCase()) ?? 0) + Number(o.total)));
    return m;
  }, [orders.data]);

  const menu = (items.data ?? []).filter((i) => i.available !== false);
  const shown = menu.filter((i) => (!cat || i.category_id === cat) && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()) || (i.code ?? "").toLowerCase() === q.trim().toLowerCase()));
  const total = cart.reduce((a, l) => a + l.price * l.qty, 0);

  function add(l: Line) {
    setCart((c) => {
      const i = c.findIndex((x) => lineKey(x) === lineKey(l) && x.price === l.price);
      if (i < 0) return [...c, l];
      return c.map((x, j) => (j === i ? { ...x, qty: Math.round((x.qty + l.qty) * 1000) / 1000 } : x));
    });
  }
  const tap = (it: Item) => (needsPicker(it) ? setPick(it) : add(lineFor(it, variantsOf(it)[0], [], store.settings ?? {})));
  const qty = (i: number, d: number) => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: x.qty + d } : x)).filter((x) => x.qty > 0));

  async function send() {
    if (!cart.length) return;
    if (type === "dine_in" && !table) return toast.error(`Pick a ${noun.toLowerCase()}`);
    if (type === "delivery" && !guest.address.trim()) return toast.error("Add the delivery address");
    setSending(true);
    try {
      const r = await placeOrder({ storeId: store.id, tableLabel: type === "dine_in" ? table : null, customerName: guest.name.trim(), customerPhone: guest.phone.trim(), note: note.trim(), lines: cart, orderType: type, address: guest.address.trim(), source: s.sources?.find((x) => x.id === source)?.name ?? "" });
      toast.success(`Order #${r.number} sent to the kitchen`);
      setCart([]);
      setNote("");
      setGuest({ name: "", phone: "", address: "" });
      setTable(null);
      orders.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSending(false);
    }
  }

  if (items.loading && !items.data) return <div className="grid place-items-center py-16"><Spinner /></div>;

  // Step 1: choose a table (or takeaway / delivery)
  if (type === "dine_in" && !table) {
    return (
      <div>
        <PageHeader title="Take order" subtitle={`Pick the ${noun.toLowerCase()}. Busy ones show their running bill.`} />
        <div className="mb-4 grid max-w-sm grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-ink/10">
          {ORDER_TYPES.filter((t) => t.id === "dine_in" || (t.id === "takeaway" ? s.takeaway !== false : true)).map((t) => (
            <button key={t.id} onClick={() => setType(t.id)} className={cn("rounded-lg py-2 text-sm font-bold", type === t.id ? "bg-zpurple text-white" : "text-ink/55")}>{t.label}</button>
          ))}
        </div>
        {!(tables.data ?? []).length ? (
          <Card className="max-w-md space-y-2 p-4">
            <p className="text-sm text-ink/60">No {noun.toLowerCase()}s added yet (QR page). Type one:</p>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("t"); if (String(v).trim()) setTable(String(v).trim()); }}>
              <Input name="t" placeholder={`${noun} number`} /><Button type="submit">Next</Button>
            </form>
          </Card>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8" data-testid="captain-tables">
            {(tables.data ?? []).map((t) => {
              const run = open.get(t.label.toLowerCase());
              return (
                <button key={t.id} onClick={() => setTable(t.label)} className={cn("aspect-square rounded-2xl p-2 text-center ring-1 transition active:scale-95", run ? "bg-amber-50 ring-amber-300" : "bg-white ring-ink/10 hover:ring-zpurple")}>
                  <p className="font-display text-2xl font-bold">{t.label}</p>
                  {run ? <p className="text-xs font-semibold text-amber-700">{inr(run)}</p> : <p className="text-xs text-ink/40">Free</p>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="pb-28 lg:pb-0">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => { setTable(null); setType("dine_in"); }} className="grid size-9 place-items-center rounded-xl bg-white ring-1 ring-ink/10" aria-label="Back"><ArrowLeft className="size-4" /></button>
        <h1 className="font-display text-xl font-bold">{type === "dine_in" ? `${noun} ${table}` : ORDER_TYPES.find((t) => t.id === type)?.label}</h1>
        {type === "dine_in" && open.get((table ?? "").toLowerCase()) ? <Badge tone="amber">Running {inr(open.get((table ?? "").toLowerCase())!)}</Badge> : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
            <Input className="pl-9" placeholder="Search dish or code" value={q} onChange={(e) => setQ(e.target.value)} data-testid="captain-search" />
          </div>
          <div className="scrollbar-none mb-3 flex gap-1.5 overflow-x-auto">
            {[{ id: "", name: "All" }, ...(cats.data ?? [])].map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ring-1", cat === c.id ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}>{c.name}</button>
            ))}
          </div>
          {!shown.length ? <EmptyState icon={<ShoppingBag className="size-6" />} title="Nothing found" text="Try another search." /> : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4" data-testid="captain-menu">
              {shown.map((it) => {
                const out = it.track_stock && Number(it.stock ?? 0) <= 0;
                return (
                  <button key={it.id} disabled={out} onClick={() => tap(it)} className="rounded-2xl bg-white p-3 text-left ring-1 ring-ink/10 transition active:scale-95 disabled:opacity-40">
                    <p className="line-clamp-2 text-sm font-semibold">{it.is_veg === true && <span className="mr-1 inline-block size-2 rounded-sm bg-emerald-500" />}{it.is_veg === false && <span className="mr-1 inline-block size-2 rounded-sm bg-red-500" />}{it.name}</p>
                    <p className="mt-1 text-xs text-ink/50">{inr(it.price)}{out && " · sold out"}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Card className="fixed inset-x-0 bottom-0 z-20 max-h-[60vh] overflow-y-auto rounded-b-none p-3 shadow-2xl lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:rounded-b-3xl lg:shadow-none" data-testid="captain-cart">
          {cart.length === 0 ? <p className="py-4 text-center text-sm text-ink/40">Tap dishes to add</p> : (
            <ul className="mb-2 space-y-1.5 text-sm">
              {cart.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span className="min-w-0">{l.name}{l.addons?.length ? <span className="block text-[11px] text-ink/45">+ {l.addons.map((a) => a.name).join(", ")}</span> : null}{l.note && <span className="block text-[11px] text-amber-700">“{l.note}”</span>}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button className="grid size-7 place-items-center rounded-lg bg-mist" onClick={() => qty(i, -1)} aria-label="Less"><Minus className="size-3" /></button>
                    <b className="w-10 text-center">{qtyLabel(l)}</b>
                    <button className="grid size-7 place-items-center rounded-lg bg-mist" onClick={() => qty(i, 1)} aria-label="More"><Plus className="size-3" /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {type !== "dine_in" && (
            <div className="mb-2 space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <Input className="h-9" placeholder="Name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} />
                <Input className="h-9" type="tel" placeholder="Mobile" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
              </div>
              {type === "delivery" && <Textarea rows={2} placeholder="Delivery address" value={guest.address} onChange={(e) => setGuest({ ...guest, address: e.target.value })} />}
              {(s.sources ?? []).length > 0 && (
                <select className="h-9 w-full rounded-xl border border-ink/10 bg-white px-2 text-sm" value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">Own order (phone / walk-in)</option>
                  {(s.sources ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              )}
            </div>
          )}
          <div className="relative mb-2">
            <StickyNote className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink/35" />
            <Input className="h-9 pl-8 text-xs" placeholder="Note for the kitchen" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button size="lg" className="w-full" onClick={send} loading={sending} disabled={!cart.length} data-testid="captain-send">
            <Send className="size-4" /> Send to kitchen · {inr(total)}
          </Button>
        </Card>
      </div>
      <ItemPicker item={pick} onClose={() => setPick(null)} onAdd={add} settings={store.settings ?? {}} />
    </div>
  );
}
