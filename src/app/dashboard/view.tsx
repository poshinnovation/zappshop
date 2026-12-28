"use client";

import { motion } from "framer-motion";
import { ArrowRight, Bell, Copy, IndianRupee, Palette, QrCode, Receipt, ShoppingBag, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useCan, useStore } from "@/components/portal/StoreContext";
import { QrImage, storeUrl } from "@/components/QR";
import { Badge, Button, Card, errMsg, PageHeader, StatCard, toast } from "@/components/ui";
import { listInvoices, listItems, listOrders, listTables } from "@/lib/api";
import { dueOf } from "@/lib/gst";
import { getShopKeys, listDueBills, listExpenses, listReservations, listStaff } from "@/lib/pos";
import { MODE_LABEL } from "@/lib/bill-format";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { isOwner } from "@/components/portal/StoreContext";
import { AlertTriangle, CalendarCheck, HandCoins } from "lucide-react";
import { useAsync, useLive } from "@/lib/hooks";
import { inr, isToday, timeAgo } from "@/lib/utils";

const statusTone = { new: "pink", preparing: "amber", ready: "green", served: "gray", cancelled: "red" } as const;

export default function Overview() {
  const ctx = useStore();
  const { store, me } = ctx;
  const owner = isOwner(ctx.access);
  const setup = useAsync(async () => {
    if (!owner) return null;
    const [tables, staff] = await Promise.all([listTables(store.id).catch(() => []), listStaff(store.id).catch(() => [])]);
    return { tables: tables.length, staff: staff.length };
  }, [store.id, owner]);
  const can = useCan();
  const extra = useAsync(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const [dues, bookings] = await Promise.all([
      can("bill") ? listDueBills(store.id).catch(() => []) : Promise.resolve([]),
      listReservations(store.id, start, new Date(start.getTime() + 86_400_000)).catch(() => []),
    ]);
    return { dues, bookings: bookings.filter((b) => b.status === "confirmed" || b.status === "requested") };
  }, [store.id]);
  const { data, reload } = useAsync(
    async () => {
      const [orders, invoices, items] = await Promise.all([listOrders(store.id), listInvoices(store.id), listItems(store.id)]);
      return { orders, invoices, items };
    },
    [store.id],
  );
  useLive(store.id, reload);

  const orders = data?.orders ?? [];
  const invoices = data?.invoices ?? [];
  const todayInv = invoices.filter((i) => isToday(i.created_at) && i.status !== "void");
  const todayOrders = orders.filter((o) => isToday(o.created_at));
  const revenue = todayInv.reduce((s, i) => s + i.total, 0) + todayOrders.filter((o) => o.status === "served" && o.payment_status !== "paid").reduce((s, o) => s + o.total, 0);
  const active = orders.filter((o) => ["new", "preparing", "ready"].includes(o.status)).length;

  const days = Array.from({ length: 7 }, (_, k) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - k));
    const key = d.toDateString();
    const total = invoices.filter((i) => i.status !== "void" && new Date(i.created_at).toDateString() === key).reduce((s, i) => s + i.total, 0);
    return { label: d.toLocaleDateString("en-IN", { weekday: "short" }), total };
  });
  const max = Math.max(1, ...days.map((d) => d.total));
  const url = storeUrl(store.slug);
  const hour = new Date().getHours();
  const lowStock = (data?.items ?? []).filter((i) => i.track_stock && Number(i.stock ?? 0) <= Math.max(0, Number(i.low_stock ?? 0)));
  const owed = (extra.data?.dues ?? []).reduce((a, i) => a + dueOf(i), 0);
  const alerts = [
    lowStock.length > 0 && { href: "/dashboard/inventory", icon: AlertTriangle, text: `${lowStock.length} item${lowStock.length > 1 ? "s" : ""} low or out of stock: ${lowStock.slice(0, 3).map((i) => i.name).join(", ")}${lowStock.length > 3 ? "…" : ""}`, tone: "bg-amber-50 text-amber-900 ring-amber-200" },
    owed > 0 && { href: "/dashboard/bills", icon: HandCoins, text: `Customers owe you ${inr(owed)} on ${extra.data?.dues.length} bill${(extra.data?.dues.length ?? 0) > 1 ? "s" : ""}`, tone: "bg-zpink-50 text-zpurple ring-zpurple/20" },
    (extra.data?.bookings.length ?? 0) > 0 && { href: "/dashboard/reservations", icon: CalendarCheck, text: `${extra.data?.bookings.length} table booking${(extra.data?.bookings.length ?? 0) > 1 ? "s" : ""} today`, tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  ].filter(Boolean) as { href: string; icon: typeof AlertTriangle; text: string; tone: string }[];

  return (
    <div>
      <PageHeader
        title={`Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${(me.full_name || "there").split(" ")[0]} 👋`}
        subtitle={`Here’s what’s happening at ${store.name} today.`}
        actions={useCan()("reports") ? <SummaryButton /> : undefined}
      />

      {owner && setup.data && data && (() => {
        const steps = [
          { done: (data.items.length ?? 0) > 0, label: "Add your menu or products", href: "/dashboard/menu" },
          { done: setup.data.tables > 0, label: "Add tables and print QR codes", href: "/dashboard/qr" },
          { done: !!(store.upi_id || store.design.upiQr), label: "Add your UPI for payments", href: "/dashboard/settings" },
          { done: store.settings?.gstin !== undefined || Number(store.tax_rate) > 0, label: "Set GST and bill charges", href: "/dashboard/settings" },
          { done: !!store.design.logo, label: "Add your logo and website look", href: "/dashboard/design" },
          { done: setup.data.staff > 0, label: "Give staff their own login", href: "/dashboard/staff" },
        ];
        const left = steps.filter((x) => !x.done);
        if (!left.length) return null;
        return (
          <Card className="mb-4 p-4" data-testid="setup-checklist">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-display font-bold">Finish setting up · {steps.length - left.length}/{steps.length}</p>
              <Link href="/dashboard/help" className="text-xs font-semibold text-zpurple">Help</Link>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-zpurple" style={{ width: `${((steps.length - left.length) / steps.length) * 100}%` }} /></div>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {left.map((x) => <Link key={x.label} href={x.href} className="flex items-center justify-between rounded-xl bg-mist/60 px-3 py-2 text-sm font-semibold hover:bg-mist">{x.label} <ArrowRight className="size-4 text-ink/40" /></Link>)}
            </div>
          </Card>
        );
      })()}
      {alerts.length > 0 && (
        <div className="mb-4 flex flex-col gap-2" data-testid="overview-alerts">
          {alerts.map((a) => (
            <Link key={a.href} href={a.href} className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold ring-1 ${a.tone}`}>
              <a.icon className="size-4 shrink-0" /> <span className="min-w-0 flex-1">{a.text}</span> <ArrowRight className="size-4" />
            </Link>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
        <StatCard label="Today’s sales" value={inr(revenue)} icon={<IndianRupee className="size-5" />} tone="pink" />
        <StatCard label="Orders today" value={String(todayOrders.length)} icon={<ShoppingBag className="size-5" />} tone="purple" />
        <StatCard label="Active orders" value={String(active)} icon={<Bell className="size-5" />} tone="green" />
        <StatCard label="Menu items" value={String(data?.items.length ?? 0)} icon={<UtensilsCrossed className="size-5" />} tone="ink" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold">Sales this week</h2>
              <p className="text-sm text-ink/50">From Quick Bill invoices</p>
            </div>
            <p className="font-display text-2xl font-bold text-gradient">{inr(days.reduce((s, d) => s + d.total, 0))}</p>
          </div>
          <div className="mt-8 flex h-56 items-end gap-3">
            {days.map((d, i) => (
              <div key={d.label + i} className="group flex h-full flex-1 flex-col items-center gap-2">
                <span className="text-[11px] font-semibold text-ink/0 transition group-hover:text-ink/70">{inr(d.total)}</span>
                <div className="flex w-full flex-1 items-end">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.max(2, (d.total / max) * 100)}%` }}
                    transition={{ delay: i * 0.06, type: "spring", stiffness: 90, damping: 16 }}
                    className={`w-full rounded-xl ${i === 6 ? "bg-brand shadow-lg shadow-zpurple/30" : "bg-zpurple-soft/60 group-hover:bg-zpurple-soft"}`}
                  />
                </div>
                <span className="text-xs font-medium text-ink/50">{d.label}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="relative overflow-hidden">
          <div className="absolute -right-10 -top-10 size-40 rounded-full bg-zpink-soft/40 blur-2xl" />
          <h2 className="relative font-display text-lg font-bold">Your store link</h2>
          <p className="relative text-sm text-ink/50">Share it or print the QR.</p>
          <QrImage text={url} className="relative mx-auto mt-4 size-40 rounded-2xl ring-8 ring-zpink-50" />
          <button
            onClick={() => {
              navigator.clipboard.writeText(url);
              toast.success("Link copied");
            }}
            className="relative mt-4 flex w-full items-center justify-between gap-2 rounded-xl bg-mist px-3 py-2.5 text-left text-xs font-medium text-ink/70 hover:bg-zpink-50"
          >
            <span className="truncate">{url}</span>
            <Copy className="size-4 shrink-0 text-zpurple" />
          </button>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Recent orders</h2>
            <Link href="/dashboard/orders" className="flex items-center gap-1 text-sm font-semibold text-zpurple hover:underline">
              Open live board <ArrowRight className="size-4" />
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink/45">No orders yet. Print your QR codes to start receiving orders.</p>
          ) : (
            <div className="divide-y divide-ink/5">
              {orders.slice(0, 6).map((o) => (
                <div key={o.id} className="flex items-center gap-4 py-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-zpink-50 font-display text-sm font-bold text-zpurple">{o.table_label ?? "—"}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">#{o.number} · {o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</p>
                    <p className="text-xs text-ink/45">{timeAgo(o.created_at)}{o.customer_name ? ` · ${o.customer_name}` : ""}</p>
                  </div>
                  <Badge tone={statusTone[o.status]}>{o.status}</Badge>
                  <span className="w-20 text-right text-sm font-bold">{inr(o.total)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Quick actions</h2>
          <div className="grid gap-3">
            {[
              { href: "/dashboard/billing", icon: Receipt, t: "Make a bill", d: "With or without products" },
              { href: "/dashboard/menu", icon: UtensilsCrossed, t: "Add menu items", d: "Categories, prices, photos" },
              { href: "/dashboard/design", icon: Palette, t: "Design your site", d: "Themes, colours, sections" },
              { href: "/dashboard/qr", icon: QrCode, t: "Print table QRs", d: "One per table or room" },
            ].map((a) => (
              <Link key={a.href} href={a.href} className="group flex items-center gap-3 rounded-2xl border border-ink/5 p-3 transition hover:-translate-y-0.5 hover:border-zpurple-soft hover:shadow-lg hover:shadow-zpurple/10">
                <span className="grid size-10 place-items-center rounded-xl bg-brand text-white shadow-md shadow-zpurple/30 transition group-hover:rotate-[-6deg]">
                  <a.icon className="size-5" />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-bold">{a.t}</p>
                  <p className="text-xs text-ink/50">{a.d}</p>
                </div>
                <ArrowRight className="size-4 text-ink/30 transition group-hover:translate-x-1 group-hover:text-zpurple" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Today's sales summary as a WhatsApp message (opens WhatsApp with it typed in). */
function SummaryButton() {
  const { store, access } = useStore();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const to = new Date(from.getTime() + 864e5);
      const [bills, exp, keys] = await Promise.all([
        listInvoices(store.id, { from, to }),
        listExpenses(store.id, from, to).catch(() => []),
        access.role === "owner" ? getShopKeys(store.id).catch(() => null) : Promise.resolve(null),
      ]);
      const ok = bills.filter((b) => b.status !== "void");
      const sales = ok.reduce((a, b) => a + b.total, 0);
      const modes = new Map<string, number>();
      for (const b of ok) for (const p of b.payments ?? []) modes.set(p.mode, (modes.get(p.mode) ?? 0) + p.amount);
      const items = new Map<string, number>();
      for (const b of ok) for (const l of b.lines) items.set(l.name, (items.get(l.name) ?? 0) + l.qty);
      const top = [...items.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, q]) => `${n} ×${q}`).join(", ");
      const spent = exp.reduce((a, e) => a + e.amount, 0);
      const text = [
        `*${store.name}*: ${from.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
        `Sales: ${inr(sales)} (${ok.length} bills${ok.length ? `, avg ${inr(sales / ok.length)}` : ""})`,
        [...modes.entries()].filter(([, v]) => v > 0).map(([k, v]) => `${MODE_LABEL[k] ?? k} ${inr(v)}`).join(" · "),
        bills.length > ok.length ? `Voided: ${bills.length - ok.length}` : "",
        spent ? `Expenses: ${inr(spent)}` : "",
        top ? `Top: ${top}` : "",
      ].filter(Boolean).join("\n");
      const to10 = (keys?.summary_phone || store.phone || "").replace(/\D/g, "").slice(-10);
      window.open(`https://wa.me/${to10.length === 10 ? "91" + to10 : ""}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="secondary" onClick={go} loading={busy} data-testid="today-summary"><MessageCircle className="size-4" /> Today’s summary</Button>;
}
