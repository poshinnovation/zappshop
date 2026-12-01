"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChefHat, CheckCheck, Clock, Flame, Receipt, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, PageHeader, toast } from "@/components/ui";
import { createInvoice, listOrders, setOrderStatus } from "@/lib/api";
import { useAsync, useLive } from "@/lib/hooks";
import type { Order, OrderStatus } from "@/lib/types";
import { cn, inr, spotFor, timeAgo } from "@/lib/utils";

const COLUMNS: { id: OrderStatus; title: string; icon: typeof Clock; next?: OrderStatus; action?: string; tone: string }[] = [
  { id: "new", title: "New", icon: Flame, next: "preparing", action: "Start preparing", tone: "from-zpink to-pink-500" },
  { id: "preparing", title: "Preparing", icon: ChefHat, next: "ready", action: "Mark ready", tone: "from-amber-400 to-orange-500" },
  { id: "ready", title: "Ready", icon: CheckCheck, next: "served", action: "Served", tone: "from-emerald-400 to-teal-500" },
  { id: "served", title: "Served today", icon: Receipt, tone: "from-slate-500 to-ink" },
];

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    o.start();
    o.stop(ctx.currentTime + 0.5);
  } catch {
    /* audio blocked until the user interacts — fine */
  }
}

export default function OrdersPage() {
  const { store } = useStore();
  const { data, reload, setData } = useAsync(() => listOrders(store.id), [store.id]);
  useLive(store.id, reload);
  const orders = data ?? [];
  const newCount = orders.filter((o) => o.status === "new").length;
  const prevNew = useRef<number | null>(null);

  useEffect(() => {
    if (data === undefined) return; // wait for the first load before comparing
    if (prevNew.current !== null && newCount > prevNew.current) {
      beep();
      toast.success("New order received 🔔");
    }
    prevNew.current = newCount;
  }, [newCount, data]);

  async function move(o: Order, status: OrderStatus) {
    setData(orders.map((x) => (x.id === o.id ? { ...x, status } : x)));
    try {
      await setOrderStatus(o.id, status);
      if (status === "served") {
        await createInvoice({ storeId: store.id, taxRate: store.tax_rate, customerName: o.customer_name, customerPhone: o.customer_phone, lines: o.lines, discount: 0, paymentMode: "cash" });
      }
    } catch (e) {
      toast.error(errMsg(e));
      reload();
    }
  }

  const today = new Date().toDateString();

  return (
    <div>
      <PageHeader
        title="Live orders"
        subtitle="Orders from your QR menu appear here instantly. Serving an order also adds it to your sales."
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
      {orders.length === 0 ? (
        <EmptyState icon={<Flame className="size-6" />} title="No orders yet" text="Open your store page from a QR code and place a test order — it will pop up here." />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const list = orders.filter((o) => o.status === col.id && (col.id !== "served" || new Date(o.created_at).toDateString() === today));
            return (
              <div key={col.id} className="rounded-3xl bg-white/70 p-3 ring-1 ring-ink/5">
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
                        <Card className="p-4">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="font-display text-lg font-bold">#{o.number}</p>
                              <p className="text-xs text-ink/50">
                                {o.table_label ? `${spotFor(store.business_type).Noun} ${o.table_label}` : "Counter"} · {timeAgo(o.created_at)}
                              </p>
                            </div>
                            {col.id !== "served" && (
                              <button onClick={() => move(o, "cancelled")} title="Cancel order" className="rounded-lg p-1 text-ink/30 hover:bg-red-50 hover:text-red-500">
                                <X className="size-4" />
                              </button>
                            )}
                          </div>
                          <ul className="mt-3 space-y-1 text-sm">
                            {o.lines.map((l, i) => (
                              <li key={i} className="flex justify-between">
                                <span><b className="text-zpurple">{l.qty}×</b> {l.name}</span>
                                <span className="text-ink/50">{inr(l.price * l.qty)}</span>
                              </li>
                            ))}
                          </ul>
                          {o.note && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">📝 {o.note}</p>}
                          {o.customer_name && <p className="mt-2 text-xs text-ink/50">👤 {o.customer_name} {o.customer_phone}</p>}
                          <div className="mt-3 flex items-center justify-between border-t border-ink/5 pt-3">
                            <span className="font-bold">{inr(o.total)}</span>
                            {col.next && (
                              <Button size="sm" onClick={() => move(o, col.next!)}>
                                {col.action}
                              </Button>
                            )}
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {list.length === 0 && <p className="py-8 text-center text-xs text-ink/35">Nothing here</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
