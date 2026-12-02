"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Banknote, BadgeCheck, BellRing, QrCode, Smartphone, Wallet } from "lucide-react";
import { useState } from "react";
import { QrImage } from "@/components/QR";
import { Modal } from "@/components/ui";
import type { Order, OrderStatus, PaymentMode } from "@/lib/types";
import { cn, inr, spotFor, timeAgo, upiLink } from "@/lib/utils";

export type PayInfo = { name: string; upi_id: string; upiQr?: string; business_type: string };

type Group = { key: string; label: string; orders: Order[]; total: number; claimed: boolean; requested: boolean; allServed: boolean; oldest: string };

const STATUS_LABEL: Record<OrderStatus, string> = { new: "New", preparing: "Cooking", ready: "Ready", served: "Served", cancelled: "Cancelled" };

/** Unpaid orders grouped by table (each counter order is its own bill). */
export function openBills(orders: Order[], noun: string): Group[] {
  const map = new Map<string, Group>();
  orders
    .filter((o) => o.status !== "cancelled" && o.payment_status !== "paid")
    .forEach((o) => {
      const key = o.table_label ? `t:${o.table_label.toLowerCase()}` : `o:${o.id}`;
      const g = map.get(key) ?? { key, label: o.table_label ? `${noun} ${o.table_label}` : `Counter · #${o.number}`, orders: [], total: 0, claimed: false, requested: false, allServed: true, oldest: o.created_at };
      g.orders.push(o);
      g.total += o.total;
      g.claimed ||= o.payment_status === "claimed";
      g.requested ||= !!o.bill_requested_at;
      g.allServed &&= o.status === "served";
      if (o.created_at < g.oldest) g.oldest = o.created_at;
      map.set(key, g);
    });
  // Customer says paid → first; then asked for the bill; then fully served tables; then oldest
  return [...map.values()].sort(
    (a, b) => Number(b.claimed) - Number(a.claimed) || Number(b.requested) - Number(a.requested) || Number(b.allServed) - Number(a.allServed) || a.oldest.localeCompare(b.oldest),
  );
}

export function TableBills({ orders, pay, onSettle, dark = false }: { orders: Order[]; pay: PayInfo; onSettle: (ids: string[], mode: PaymentMode) => Promise<void>; dark?: boolean }) {
  const noun = spotFor(pay.business_type).Noun;
  const bills = openBills(orders, noun);
  const [busy, setBusy] = useState<string | null>(null);
  const [qrFor, setQrFor] = useState<Group | null>(null);

  async function settle(g: Group, mode: PaymentMode) {
    setBusy(g.key + mode);
    try {
      await onSettle(g.orders.map((o) => o.id), mode);
    } finally {
      setBusy(null);
    }
  }

  const sub = dark ? "text-white/50" : "text-ink/50";
  return (
    <div className="space-y-3">
      <AnimatePresence mode="popLayout">
        {bills.map((g) => (
          <motion.div
            key={g.key}
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            data-testid="bill-card"
            className={cn("rounded-2xl p-4 ring-1", dark ? "bg-night-2 ring-white/10" : "bg-white shadow-sm ring-ink/5", g.claimed ? (dark ? "ring-2 ring-emerald-400/60" : "ring-2 ring-emerald-400") : g.requested && (dark ? "ring-2 ring-amber-400/70" : "ring-2 ring-amber-400"))}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-lg font-bold">{g.label}</p>
                <p className={cn("text-xs", sub)}>
                  {g.orders.length} order{g.orders.length > 1 ? "s" : ""} · {timeAgo(g.oldest)}
                </p>
              </div>
              <p className="font-display text-xl font-bold" data-testid="bill-total">{inr(g.total)}</p>
            </div>
            {g.requested && !g.claimed && (
              <p className={cn("mt-2 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold", dark ? "bg-amber-400/15 text-amber-300" : "bg-amber-50 text-amber-700")} data-testid="bill-asked">
                <BellRing className="size-4" /> Asked for the bill. Collect payment, then mark it paid.
              </p>
            )}
            {g.claimed && (
              <p className={cn("mt-2 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold", dark ? "bg-emerald-400/15 text-emerald-300" : "bg-emerald-50 text-emerald-700")}>
                <BadgeCheck className="size-4" /> Customer says paid by UPI. Check your UPI app, then confirm.
              </p>
            )}
            <ul className={cn("mt-2 space-y-0.5 text-xs", sub)}>
              {g.orders.map((o) => (
                <li key={o.id} className="flex justify-between gap-2">
                  <span className="truncate">#{o.number} · {o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</span>
                  <span className="shrink-0 font-semibold">{STATUS_LABEL[o.status]}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                disabled={!!busy}
                onClick={() => settle(g, "cash")}
                className={cn("flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold disabled:opacity-50", dark ? "bg-white/10 hover:bg-white/15" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100")}
              >
                <Banknote className="size-3.5" /> Paid cash
              </button>
              <button
                disabled={!!busy}
                onClick={() => settle(g, "upi")}
                className={cn("flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold disabled:opacity-50", g.claimed ? "bg-emerald-500 text-white" : dark ? "bg-white/10 hover:bg-white/15" : "bg-zpink-50 text-zpurple hover:bg-zpurple/10")}
              >
                <Smartphone className="size-3.5" /> Paid UPI
              </button>
              <button
                onClick={() => setQrFor(g)}
                className={cn("flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold", dark ? "bg-white/10 hover:bg-white/15" : "bg-mist text-ink/70 hover:bg-ink/10")}
              >
                <QrCode className="size-3.5" /> Show QR
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      {bills.length === 0 && <p className={cn("py-8 text-center text-xs", dark ? "text-white/30" : "text-ink/35")}>All bills paid</p>}

      <Modal open={!!qrFor} onClose={() => setQrFor(null)} title={qrFor ? `${qrFor.label} · ${inr(qrFor.total)}` : ""}>
        {qrFor && <PayQr pay={pay} amount={qrFor.total} note={`${pay.name} ${qrFor.label}`} />}
      </Modal>
    </div>
  );
}

/** Big pay QR: from the UPI ID (amount filled in) or the uploaded QR photo. */
export function PayQr({ pay, amount, note }: { pay: PayInfo; amount: number; note: string }) {
  if (pay.upi_id) {
    return (
      <div className="text-center">
        <QrImage text={upiLink(pay.upi_id, pay.name, amount, note)} className="mx-auto aspect-square w-full max-w-[260px]" />
        <p className="mt-3 font-display text-3xl font-bold text-ink">{inr(amount)}</p>
        <p className="text-sm text-ink/50">Scan with any UPI app · {pay.upi_id}</p>
      </div>
    );
  }
  if (pay.upiQr) {
    return (
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pay.upiQr} alt="UPI QR code" className="mx-auto aspect-square w-full max-w-[260px] rounded-xl object-contain" />
        <p className="mt-3 font-display text-3xl font-bold text-ink">{inr(amount)}</p>
        <p className="text-sm text-ink/50">Scan and enter this amount</p>
      </div>
    );
  }
  return (
    <div className="py-6 text-center text-ink/60">
      <Wallet className="mx-auto size-10 text-zpurple" />
      <p className="mt-3 font-semibold">No UPI set up yet</p>
      <p className="mt-1 text-sm">Add your UPI ID or upload your UPI QR in Settings → Payments.</p>
    </div>
  );
}
