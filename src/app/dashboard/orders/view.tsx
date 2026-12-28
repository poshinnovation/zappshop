"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRightLeft, Bell, Link2, BellRing, Bike, ChefHat, CheckCheck, Clock, Flame, GlassWater, Percent, Scissors, ShoppingBag, Wallet, X } from "lucide-react";
import { useMemo, useState } from "react";
import { autoWhatsapp, CheckoutPanel, PAY_MODES, quickDraft, type CheckoutContext } from "@/components/pos/Checkout";
import { useCan, useStore } from "@/components/portal/StoreContext";
import { Receipt } from "@/components/Receipt";
import { TableBills, mergedLines, openBills, type Group } from "@/components/TableBills";
import { Badge, Button, Card, EmptyState, errMsg, Input, Modal, PageHeader, toast } from "@/components/ui";
import { listOrders, listTables, setOrderStatus } from "@/lib/api";
import { TYPE_LABEL } from "@/lib/bill-format";
import { useAsync, useLive } from "@/lib/hooks";
import { saveBillsOrQueue } from "@/lib/offline";
import { listRequests, moveOrders, paymentLink, requestDone } from "@/lib/pos";
import { QrImage } from "@/components/QR";
import type { Invoice, Line, Order, OrderStatus, PaymentMode, PayMethod, ServiceRequest, Store } from "@/lib/types";
import { cn, inr, spotFor, timeAgo } from "@/lib/utils";

const COLUMNS: { id: OrderStatus; title: string; icon: typeof Clock; next: OrderStatus; action: string; tone: string }[] = [
  { id: "new", title: "New", icon: Flame, next: "preparing", action: "Start preparing", tone: "from-zpink to-pink-500" },
  { id: "preparing", title: "Preparing", icon: ChefHat, next: "ready", action: "Mark ready", tone: "from-amber-400 to-orange-500" },
  { id: "ready", title: "Ready", icon: CheckCheck, next: "served", action: "Served", tone: "from-emerald-400 to-teal-500" },
];

const REQ: Record<ServiceRequest["kind"], { label: string; icon: typeof Bell }> = {
  waiter: { label: "Calling waiter", icon: BellRing },
  water: { label: "Wants water", icon: GlassWater },
  bill: { label: "Wants the bill", icon: Wallet },
};

/** Checkout details of a table's open orders (type, customer, channel). */
function ctxOf(g: Group): CheckoutContext {
  const first = g.orders[0];
  return {
    orderIds: g.orders.map((o) => o.id),
    tableLabel: first?.table_label ?? null,
    type: first?.order_type ?? (first?.table_label ? "dine_in" : "takeaway"),
    customerName: g.orders.find((o) => o.customer_name)?.customer_name ?? "",
    customerPhone: g.orders.find((o) => o.customer_phone)?.customer_phone ?? "",
    source: "",
  };
}

export default function OrdersPage() {
  const { store } = useStore();
  const can = useCan();
  const { data, reload, setData } = useAsync(() => listOrders(store.id), [store.id]);
  const calls = useAsync(() => listRequests(store.id).catch(() => [] as ServiceRequest[]), [store.id]);
  useLive(store.id, () => { reload(); calls.reload(); });
  const orders = useMemo(() => data ?? [], [data]);
  const noun = spotFor(store.business_type).Noun;
  const [receipt, setReceipt] = useState<Invoice | null>(null);
  const [tab, setTab] = useState<string>("new");
  const [checkout, setCheckout] = useState<Group | null>(null);
  const [splitting, setSplitting] = useState<Group | null>(null);
  const [moving, setMoving] = useState<Group | null>(null);
  const [linkFor, setLinkFor] = useState<Group | null>(null);
  // The bell + toast for new orders lives in the top bar (OrderAlerts), so it rings on every page.

  async function move(o: Order, status: OrderStatus) {
    if (status === "cancelled" && !confirm(`Cancel order #${o.number}? This is recorded in the activity log.`)) return;
    setData(orders.map((x) => (x.id === o.id ? { ...x, status } : x)));
    try {
      await setOrderStatus(o.id, status);
    } catch (e) {
      toast.error(errMsg(e));
      reload();
    }
  }

  function paidLocally(ids: string[], mode: PaymentMode) {
    setData(orders.map((o) => (ids.includes(o.id) ? { ...o, payment_status: "paid", payment_mode: mode } : o)));
  }

  /** Quick "Paid cash / UPI": one bill for the whole table with the shop's normal charges. */
  async function settle(ids: string[], mode: PaymentMode) {
    if (!can("bill")) return toast.error("You are not allowed to take payments");
    const group = openBills(orders, noun).find((g) => g.orders.some((o) => ids.includes(o.id)));
    if (!group) return;
    try {
      const draft = quickDraft(store, mergedLines(group), ctxOf(group), mode as PayMethod);
      const { invoices, offline } = await saveBillsOrQueue(store.id, [draft], ids);
      paidLocally(ids, mode);
      if (!offline) autoWhatsapp(store, invoices);
      const r = invoices[0];
      toast.success(offline ? "No internet: bill saved on this device. It uploads by itself." : `Paid by ${mode === "upi" ? "UPI" : "cash"} · Bill #${r.number} · ${inr(r.total)}`);
      setReceipt(r);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      reload();
    }
  }

  function saved(g: Group, bills: Invoice[], offline: boolean) {
    paidLocally(g.orders.map((o) => o.id), bills.length > 1 ? "mixed" : bills[0].payment_mode);
    setCheckout(null);
    setSplitting(null);
    if (offline) toast.success("No internet: saved on this device. It uploads by itself.");
    else toast.success(bills.length > 1 ? `${bills.length} bills saved · #${bills.map((b) => b.number).join(", #")}` : `Bill #${bills[0].number} saved`);
    setReceipt(bills[0]);
    reload();
  }

  const bills = openBills(orders, noun);
  const active = orders.filter((o) => ["new", "preparing", "ready"].includes(o.status) || (o.status === "served" && o.payment_status !== "paid"));
  const waiting = calls.data ?? [];

  return (
    <div>
      <PageHeader
        title="Live orders"
        subtitle="New orders ring on every page. When a table is done, collect payment: that creates the bill and clears the table. Use Bill & pay for discounts, split payments or credit."
        actions={
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            Live
          </span>
        }
      />

      {waiting.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" data-testid="waiter-calls">
          {waiting.map((r) => {
            const k = REQ[r.kind] ?? REQ.waiter;
            return (
              <button
                key={r.id}
                onClick={async () => {
                  calls.setData(waiting.filter((x) => x.id !== r.id));
                  await requestDone(r.id).catch((e) => toast.error(errMsg(e)));
                }}
                className="flex items-center gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
                title="Tap when done"
              >
                <k.icon className="size-4 animate-pulse" />
                {noun} {r.table_label}: {k.label} · {timeAgo(r.created_at)}
                <CheckCheck className="size-4 text-emerald-600" />
              </button>
            );
          })}
        </div>
      )}

      {active.length === 0 ? (
        <EmptyState icon={<Flame className="size-6" />} title="No open orders" text="Open your store page from a QR code and place a test order. It will pop up here with a sound." />
      ) : (
        <>
        {/* Phone: one list at a time, like an app */}
        <div className="sticky top-16 z-10 -mx-4 mb-4 grid grid-cols-4 gap-1 bg-mist/95 px-4 py-2 backdrop-blur lg:hidden" data-testid="order-tabs">
          {[...COLUMNS.map((c) => ({ id: c.id as string, title: c.title, n: orders.filter((o) => o.status === c.id).length })), { id: "bills", title: "Bills", n: bills.length }].map((x) => (
            <button
              key={x.id}
              onClick={() => setTab(x.id)}
              className={cn("relative rounded-xl py-2 text-xs font-bold transition", tab === x.id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")}
            >
              {x.title}
              {x.n > 0 && <span className={cn("ml-1 rounded-full px-1.5 py-0.5 text-[10px]", x.id === "new" ? "bg-zpink text-white" : "bg-ink/10")}>{x.n}</span>}
            </button>
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const list = orders.filter((o) => o.status === col.id);
            return (
              <div key={col.id} className={cn("rounded-3xl bg-white/70 p-3 ring-1 ring-ink/5", tab !== col.id && "hidden lg:block")}>
                <div className="mb-3 flex items-center justify-between px-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className={cn("grid size-8 place-items-center rounded-xl bg-gradient-to-br text-white", col.tone)}>
                      <col.icon className="size-4" />
                    </span>
                    <h2 className="font-display font-bold">{col.title}</h2>
                  </div>
                  <Badge tone="gray">{list.length}</Badge>
                </div>
                <div className="space-y-3">
                  <AnimatePresence mode="popLayout">
                    {list.map((o) => (
                      <motion.div key={o.id} layout initial={{ opacity: 0, scale: 0.9, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: "spring", stiffness: 300, damping: 26 }}>
                        <OrderCard o={o} noun={noun} action={col.action} onNext={() => move(o, col.next)} onCancel={() => move(o, "cancelled")} />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {list.length === 0 && <p className="py-8 text-center text-xs text-ink/35">Nothing here</p>}
                </div>
              </div>
            );
          })}
          <div className={cn("rounded-3xl bg-white/70 p-3 ring-1 ring-ink/5", tab !== "bills" && "hidden lg:block")}>
            <div className="mb-3 flex items-center justify-between px-2 pt-1">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-zpurple to-zpurple-deep text-white">
                  <Wallet className="size-4" />
                </span>
                <h2 className="font-display font-bold">Bills to collect</h2>
              </div>
              <Badge tone="purple">{bills.length}</Badge>
            </div>
            <TableBills
              orders={orders}
              store={store}
              pay={{ name: store.name, upi_id: store.upi_id, upiQr: store.design.upiQr, business_type: store.business_type }}
              onSettle={settle}
              actions={(g, close) => (
                <>
                  <SmallBtn icon={Percent} onClick={() => { close(); setCheckout(g); }} testid="bill-pay">Bill & pay</SmallBtn>
                  <SmallBtn icon={Scissors} onClick={() => { close(); setSplitting(g); }} testid="split-bill">Split bill</SmallBtn>
                  <SmallBtn icon={ArrowRightLeft} onClick={() => { close(); setMoving(g); }} testid="move-table">Move / merge</SmallBtn>
                  {store.settings?.onlinePay && <SmallBtn icon={Link2} onClick={() => { close(); setLinkFor(g); }} testid="pay-link">Payment QR</SmallBtn>}
                </>
              )}
            />
          </div>
        </div>
        </>
      )}

      <Modal open={!!checkout} onClose={() => setCheckout(null)} title={checkout ? `${checkout.label} · bill & pay` : ""}>
        {checkout && (
          <CheckoutPanel store={store} lines={mergedLines(checkout)} ctx={ctxOf(checkout)} pickType onSaved={(b, info) => saved(checkout, b, info.offline)} />
        )}
      </Modal>
      <Modal open={!!splitting} onClose={() => setSplitting(null)} title={splitting ? `${splitting.label} · split bill` : ""} wide>
        {splitting && <SplitBill store={store} group={splitting} onSaved={(b, offline) => saved(splitting, b, offline)} />}
      </Modal>
      <Modal open={!!moving} onClose={() => setMoving(null)} title={moving ? `Move ${moving.label}` : ""}>
        {moving && <MoveTable storeId={store.id} group={moving} noun={noun} others={bills.filter((b) => b.key !== moving.key)} onDone={() => { setMoving(null); reload(); }} />}
      </Modal>
      <Modal open={!!linkFor} onClose={() => setLinkFor(null)} title={linkFor ? `${linkFor.label} · pay online` : ""}>
        {linkFor && <PayLink storeId={store.id} group={linkFor} paid={!openBills(orders, noun).some((b) => b.key === linkFor.key)} />}
      </Modal>
      <Modal open={!!receipt} onClose={() => setReceipt(null)} title={receipt ? `Bill #${receipt.number || "(offline)"} · paid ✓` : ""}>
        {receipt && <Receipt store={store} invoice={receipt} />}
      </Modal>
    </div>
  );
}

function SmallBtn({ icon: Icon, children, onClick, testid }: { icon: typeof Bell; children: React.ReactNode; onClick: () => void; testid?: string }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink/65 ring-1 ring-ink/10 hover:text-zpurple" data-testid={testid}>
      <Icon className="size-3.5" /> {children}
    </button>
  );
}

function OrderCard({ o, noun, action, onNext, onCancel }: { o: Order; noun: string; action: string; onNext: () => void; onCancel: () => void }) {
  const type = o.order_type ?? "dine_in";
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-display text-lg font-bold">
            #{o.number}
            {o.payment_status === "paid" && <Badge tone="green" className="ml-2 align-middle">Paid</Badge>}
            {type !== "dine_in" && (
              <Badge tone={type === "delivery" ? "blue" : "amber"} className="ml-2 align-middle">
                {type === "delivery" ? <Bike className="mr-1 inline size-3" /> : <ShoppingBag className="mr-1 inline size-3" />}
                {TYPE_LABEL[type]}
              </Badge>
            )}
            {o.source && <Badge tone="purple" className="ml-2 align-middle">{o.source}</Badge>}
          </p>
          <p className="text-xs text-ink/50">
            {o.table_label ? `${noun} ${o.table_label}` : "Counter"} · {timeAgo(o.created_at)}
            {o.staff_name && ` · by ${o.staff_name}`}
          </p>
        </div>
        <button onClick={onCancel} title="Cancel order" className="rounded-lg p-1 text-ink/30 hover:bg-red-50 hover:text-red-500">
          <X className="size-4" />
        </button>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {o.lines.map((l, i) => (
          <li key={i}>
            <div className="flex justify-between">
              <span><b className="text-zpurple">{l.qty}×</b> {l.name}</span>
              <span className="text-ink/50">{inr(l.price * l.qty)}</span>
            </div>
            {l.addons?.length ? <p className="pl-5 text-[11px] text-ink/50">+ {l.addons.map((a) => a.name).join(", ")}</p> : null}
            {l.note ? <p className="pl-5 text-[11px] text-amber-700">“{l.note}”</p> : null}
          </li>
        ))}
      </ul>
      {o.note && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">📝 {o.note}</p>}
      {o.customer_name || o.customer_phone ? <p className="mt-2 text-xs text-ink/50">👤 {o.customer_name} {o.customer_phone}</p> : null}
      {o.address && <p className="mt-1 text-xs text-ink/60">📍 {o.address}</p>}
      <div className="mt-3 flex items-center justify-between border-t border-ink/5 pt-3">
        <span className="font-bold">{inr(o.total)}</span>
        <Button size="sm" onClick={onNext}>{action}</Button>
      </div>
    </Card>
  );
}

/** Split a table into several bills by item; every bill gets its own payment. Saved together. */
function SplitBill({ store, group, onSaved }: { store: Store; group: Group; onSaved: (bills: Invoice[], offline: boolean) => void }) {
  const lines = useMemo(() => mergedLines(group), [group]);
  const [count, setCount] = useState(2);
  // qty[lineIndex][billIndex] for bills 2..n; bill 1 gets the rest.
  const [qty, setQty] = useState<number[][]>(() => lines.map(() => []));
  const [modes, setModes] = useState<PayMethod[]>(["cash", "cash", "cash", "cash", "cash", "cash"]);
  const [busy, setBusy] = useState(false);

  const get = (li: number, bi: number) => qty[li]?.[bi] ?? 0;
  const restOf = (li: number) => Math.round((lines[li].qty - Array.from({ length: count - 1 }, (_, k) => get(li, k + 1)).reduce((a, b) => a + b, 0)) * 1000) / 1000;
  const set = (li: number, bi: number, v: number) => {
    const others = Array.from({ length: count - 1 }, (_, k) => (k + 1 === bi ? 0 : get(li, k + 1))).reduce((a, b) => a + b, 0);
    const max = lines[li].qty - others;
    const n = Math.max(0, Math.min(max, v));
    setQty(qty.map((row, i) => (i === li ? Object.assign([...row], { [bi]: n }) : row)));
  };
  const billLines = (bi: number): Line[] =>
    lines.map((l, li) => ({ ...l, qty: bi === 0 ? restOf(li) : get(li, bi) })).filter((l) => l.qty > 0);

  const ctx = ctxOf(group);
  const drafts = Array.from({ length: count }, (_, bi) => billLines(bi)).map((ls, bi) => (ls.length ? quickDraft(store, ls, ctx, modes[bi]) : null));

  async function save() {
    const list = drafts.filter((d): d is NonNullable<typeof d> => !!d);
    if (list.length < 2) return toast.error("Move some items to the other bill first");
    if (list.some((d) => d.payment_mode === "due" && !d.customer_phone)) return toast.error("Credit needs the customer's mobile number. Use Bill & pay instead.");
    setBusy(true);
    try {
      const { invoices, offline } = await saveBillsOrQueue(store.id, list, group.orders.map((o) => o.id));
      if (!offline) autoWhatsapp(store, invoices);
      onSaved(invoices, offline);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 text-sm" data-testid="split-modal">
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink/60">Choose how many of each item go on each bill. Bill 1 gets whatever is left.</p>
        <div className="flex shrink-0 items-center gap-1">
          <button className="size-8 rounded-lg bg-mist font-bold" onClick={() => setCount(Math.max(2, count - 1))} aria-label="Fewer bills">−</button>
          <span className="w-16 text-center font-bold">{count} bills</span>
          <button className="size-8 rounded-lg bg-mist font-bold" onClick={() => setCount(Math.min(6, count + 1))} aria-label="More bills">+</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="text-xs text-ink/50">
              <th className="py-1 pr-2">Item</th>
              {Array.from({ length: count }, (_, bi) => <th key={bi} className="px-1 py-1 text-center">Bill {bi + 1}</th>)}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, li) => (
              <tr key={li} className="border-t border-ink/5">
                <td className="py-1.5 pr-2">{l.qty}× {l.name}</td>
                <td className="px-1 text-center font-bold tabular-nums">{restOf(li)}</td>
                {Array.from({ length: count - 1 }, (_, k) => (
                  <td key={k} className="px-1">
                    <Input className="h-8 w-16 text-center" type="number" min="0" step="any" inputMode="decimal" value={get(li, k + 1) || ""} placeholder="0" onChange={(e) => set(li, k + 1, Number(e.target.value) || 0)} data-testid={`split-qty-${li}-${k + 1}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {drafts.map((d, bi) => (
          <div key={bi} className={cn("rounded-2xl p-3 ring-1", d ? "bg-white ring-ink/10" : "bg-mist/60 ring-ink/5")}>
            <div className="flex items-center justify-between">
              <b>Bill {bi + 1}</b>
              <b className="tabular-nums" data-testid={`split-total-${bi}`}>{d ? inr(d.total) : "empty"}</b>
            </div>
            {d && (
              <div className="mt-2 flex flex-wrap gap-1">
                {PAY_MODES.filter((m) => m.id !== "online").map((m) => (
                  <button key={m.id} onClick={() => setModes(Object.assign([...modes], { [bi]: m.id }))} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", modes[bi] === m.id ? "bg-zpurple text-white" : "bg-mist text-ink/60")}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <Button className="w-full" size="lg" onClick={save} loading={busy} data-testid="split-save">
        Save {drafts.filter(Boolean).length} bills
      </Button>
    </div>
  );
}

/** Move a table's orders to another table; picking a table that has open orders merges the bills. */
function MoveTable({ storeId, group, noun, others, onDone }: { storeId: string; group: Group; noun: string; others: Group[]; onDone: () => void }) {
  const tables = useAsync(() => listTables(storeId).catch(() => []), [storeId]);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const busyTables = others.filter((g) => g.orders[0]?.table_label).map((g) => g.orders[0].table_label as string);

  async function go(label: string) {
    if (!label.trim()) return toast.error(`Type or pick a ${noun.toLowerCase()}`);
    setBusy(true);
    try {
      await moveOrders(group.orders.map((o) => o.id), label);
      toast.success(busyTables.some((t) => t.toLowerCase() === label.trim().toLowerCase()) ? `Merged into ${noun} ${label}` : `Moved to ${noun} ${label}`);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm" data-testid="move-modal">
      <p className="text-ink/60">Pick the new {noun.toLowerCase()}. If it already has open orders, the two bills become one.</p>
      <div className="flex flex-wrap gap-1.5">
        {(tables.data ?? []).filter((t) => t.label !== group.orders[0]?.table_label).map((t) => (
          <button key={t.id} disabled={busy} onClick={() => go(t.label)} className={cn("rounded-xl px-3 py-2 font-semibold ring-1", busyTables.includes(t.label) ? "bg-amber-50 text-amber-800 ring-amber-300" : "bg-white ring-ink/10 hover:ring-zpurple")}>
            {t.label}{busyTables.includes(t.label) && " · merge"}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input placeholder={`${noun} name or number`} value={to} onChange={(e) => setTo(e.target.value)} data-testid="move-to" />
        <Button onClick={() => go(to)} loading={busy}>Move</Button>
      </div>
    </div>
  );
}

/** Razorpay payment QR for a table: when the customer pays, the bill is made and the table clears by itself. */
function PayLink({ storeId, group, paid }: { storeId: string; group: Group; paid: boolean }) {
  const link = useAsync(() => paymentLink(storeId, group.orders.map((o) => o.id)), [storeId, group.key]);
  const phone = group.orders.find((o) => o.customer_phone)?.customer_phone?.replace(/\D/g, "").slice(-10) ?? "";
  if (paid) return <p className="py-10 text-center font-display text-2xl font-bold text-emerald-600" data-testid="pay-link-paid">Paid ✓ The bill was made by itself.</p>;
  if (link.error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{link.error}</p>;
  if (!link.data) return <p className="py-10 text-center text-sm text-ink/50">Making the payment link…</p>;
  return (
    <div className="space-y-3 text-center" data-testid="pay-link-box">
      <QrImage text={link.data.url} className="mx-auto aspect-square w-full max-w-[260px]" />
      <p className="font-display text-3xl font-bold">{inr(link.data.amount)}</p>
      <p className="text-sm text-ink/55">Scan to pay by UPI or card. This screen turns green when the money arrives.</p>
      <div className="flex justify-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(link.data!.url); toast.success("Link copied"); }}>Copy link</Button>
        {phone.length === 10 && <a className="inline-flex items-center rounded-xl bg-emerald-50 px-3 text-sm font-semibold text-emerald-700" target="_blank" rel="noreferrer" href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Your bill: ${inr(link.data.amount)}. Pay here: ${link.data.url}`)}`}>Send on WhatsApp</a>}
      </div>
    </div>
  );
}
