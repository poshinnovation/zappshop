"use client";

import { Banknote, BadgePercent, BookUser, CreditCard, Gift, Globe2, IdCard, Percent, Plus, Printer, Receipt as ReceiptIcon, Smartphone, Star, Ticket, Trash2, UserRound, Wallet, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useCan } from "@/components/portal/StoreContext";
import { printBill, useBluetooth } from "@/components/Printer";
import { systemPrint } from "@/components/Receipt";
import { Button, errMsg, Input, toast } from "@/components/ui";
import type { BillDraft } from "@/lib/api";
import { connectPrinter } from "@/lib/bt-printer";
import { couponDiscount, isGstin, modeOf, settingsOf, storeBill } from "@/lib/gst";
import { saveBillsOrQueue } from "@/lib/offline";
import { findCoupon, findCustomer, findGiftCard, sendWhatsappBill } from "@/lib/pos";
import { memberPlan } from "@/lib/pricing";
import type { Coupon, Customer, Invoice, Line, OrderType, Payment, PayMethod, Store } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

export const PAY_MODES: { id: PayMethod; label: string; icon: typeof Banknote }[] = [
  { id: "cash", label: "Cash", icon: Banknote },
  { id: "upi", label: "UPI", icon: Smartphone },
  { id: "card", label: "Card", icon: CreditCard },
  { id: "due", label: "Credit", icon: BookUser },
  { id: "online", label: "Online", icon: Globe2 },
];

export const ORDER_TYPES: { id: OrderType; label: string }[] = [
  { id: "dine_in", label: "Dine-in" },
  { id: "takeaway", label: "Takeaway" },
  { id: "delivery", label: "Delivery" },
];

export type CheckoutContext = {
  orderIds?: string[];
  tableLabel?: string | null;
  type?: OrderType;
  customerName?: string;
  customerPhone?: string;
  source?: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Shop turned on "send every bill on WhatsApp": send saved bills that have a mobile number. */
export function autoWhatsapp(store: Store, bills: Invoice[]) {
  if (!settingsOf(store).waAuto) return;
  for (const b of bills) {
    if (b.pending || !b.id || b.customer_phone.replace(/\D/g, "").length < 10) continue;
    sendWhatsappBill(b.id).then(() => toast.success(`Bill #${b.number} sent on WhatsApp`)).catch((e) => toast.error(`WhatsApp: ${errMsg(e)}`));
  }
}

/** A bill draft from lines with the store's normal charges and one payment mode (quick "Paid cash"). */
export function quickDraft(store: Store, lines: Line[], ctx: CheckoutContext, mode: PayMethod): BillDraft {
  const b = storeBill(store, lines, { type: ctx.type });
  return {
    customer_name: ctx.customerName ?? "", customer_phone: ctx.customerPhone ?? "", lines,
    subtotal: b.subtotal, discount: 0, tax: b.tax, total: b.total, payment_mode: mode, payments: [{ mode, amount: b.total }],
    order_type: ctx.type ?? "dine_in", table_label: ctx.tableLabel ?? null, source: ctx.source ?? "",
    service_charge: b.service_charge, packaging: b.packaging, delivery_charge: b.delivery_charge, round_off: b.round_off,
    cgst: b.cgst, sgst: b.sgst, igst: b.igst, tax_breakup: b.tax_breakup, tax_inclusive: !!settingsOf(store).taxInclusive,
  };
}

type Props = {
  store: Store;
  lines: Line[];
  ctx: CheckoutContext;
  /** Called after the bill(s) are saved (online or on this device). */
  onSaved: (bills: Invoice[], info: { offline: boolean; printed: boolean }) => void;
  /** Show the order type picker (Quick Bill). */
  pickType?: boolean;
  /** Fires with the live total (for the phone bar / customer display). */
  onTotal?: (total: number, info: { discount: number; tax: number }) => void;
};

/** Payment, discount, customer, loyalty and save buttons for a bill. */
export function CheckoutPanel({ store, lines, ctx, onSaved, pickType, onTotal }: Props) {
  const can = useCan();
  const s = settingsOf(store);
  const bt = useBluetooth();
  const [type, setType] = useState<OrderType>(ctx.type ?? "dine_in");
  const [customer, setCustomer] = useState({ name: ctx.customerName ?? "", phone: ctx.customerPhone ?? "", gstin: "" });
  const [showCustomer, setShowCustomer] = useState(!!(ctx.customerName || ctx.customerPhone));
  const [showGst, setShowGst] = useState(false);
  const [found, setFound] = useState<Customer | null>(null);
  const [disc, setDisc] = useState("");
  const [discPct, setDiscPct] = useState(false);
  const [reason, setReason] = useState("");
  const [couponText, setCouponText] = useState("");
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [noService, setNoService] = useState(false);
  const [redeem, setRedeem] = useState(false);
  const [source, setSource] = useState(ctx.source ?? "");
  const [mode, setMode] = useState<PayMethod>(ctx.source ? "online" : "cash");
  const [split, setSplit] = useState<{ mode: PayMethod; amount: string; ref?: string }[] | null>(null);
  const [memberOn, setMemberOn] = useState(true);
  const [giftCode, setGiftCode] = useState<string | null>(null);
  const [tendered, setTendered] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"" | "save" | "print">("");

  // Look up the customer by mobile number (points, money owed, saved name).
  useEffect(() => {
    const p = customer.phone.replace(/\D/g, "");
    if (p.length < 10) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale lookup
      setFound(null);
      return;
    }
    let live = true;
    findCustomer(store.id, p).then((c) => {
      if (!live) return;
      setFound(c);
      if (c) setCustomer((x) => ({ ...x, name: x.name || c.name, gstin: x.gstin || c.gstin }));
    }).catch(() => {});
    return () => { live = false; };
  }, [customer.phone, store.id]);

  const gross = useMemo(() => r2(lines.reduce((a, l) => a + l.price * l.qty, 0)), [lines]);
  const manual = Math.min(gross, Math.max(0, (Number(disc) || 0) * (discPct ? gross / 100 : 1)));
  const cp = couponDiscount(coupon, gross);
  const lo = s.loyalty;
  const pointValue = lo?.enabled ? Number(lo.pointValue) || 0 : 0;
  const canRedeem = !!found && pointValue > 0 && found.points >= (lo?.minRedeem || 0) && found.points > 0;
  const room = Math.max(0, gross - manual - cp.amount);
  const pointsUsed = redeem && canRedeem ? Math.min(found!.points, Math.floor(room / pointValue)) : 0;
  const plan = memberPlan(s, found);
  const memberAmt = plan && memberOn ? r2((Math.max(0, gross - manual - cp.amount) * plan.discount) / 100) : 0;
  const discount = r2(Math.min(gross, memberAmt + manual + cp.amount + pointsUsed * pointValue));
  const interState = !!(customer.gstin && s.gstin && isGstin(customer.gstin) && customer.gstin.slice(0, 2) !== s.gstin.slice(0, 2)) || !!s.interState;
  const bill = storeBill(store, lines, { type, discount, noService, interState });
  const src = (s.sources ?? []).find((x) => x.id === source);
  const commission = src ? r2((bill.total * src.commission) / 100) : 0;

  const payments: Payment[] = split
    ? split.map((p) => ({ mode: p.mode, amount: r2(Number(p.amount) || 0), ...(p.ref ? { ref: p.ref } : {}) })).filter((p) => p.amount > 0)
    : [{ mode, amount: bill.total }];
  const paid = r2(payments.reduce((a, p) => a + p.amount, 0));
  const left = r2(bill.total - paid);
  const change = !split && mode === "cash" && Number(tendered) > bill.total ? r2(Number(tendered) - bill.total) : 0;

  useEffect(() => {
    onTotal?.(bill.total, { discount, tax: bill.tax });
  }, [bill.total, discount, bill.tax, onTotal]);

  async function applyCoupon() {
    if (!couponText.trim()) return;
    const c = await findCoupon(store.id, couponText).catch(() => null);
    if (!c) return toast.error("No coupon with that code");
    const r = couponDiscount(c, gross);
    if (r.error) return toast.error(r.error);
    setCoupon(c);
    toast.success(`Coupon ${c.code}: ${inr(r.amount)} off`);
  }

  /** Pay part (or all) of the bill from the customer's wallet. */
  function payFromWallet() {
    const w = Math.min(found?.wallet ?? 0, bill.total);
    if (w <= 0) return;
    const rest = r2(bill.total - w);
    setSplit([{ mode: "wallet", amount: String(w) }, ...(rest > 0 ? [{ mode: "cash" as PayMethod, amount: String(rest) }] : [])]);
  }

  async function applyGift() {
    const g = await findGiftCard(store.id, giftCode ?? "").catch(() => null);
    if (!g || !g.active) return toast.error("No active gift card with that code");
    if (g.expires_at && new Date(g.expires_at).getTime() < Date.now()) return toast.error("This gift card has expired");
    if (g.balance <= 0) return toast.error("This gift card has no balance left");
    const amt = Math.min(g.balance, bill.total);
    const rest = r2(bill.total - amt);
    setSplit([{ mode: "gift", amount: String(amt), ref: g.code }, ...(rest > 0 ? [{ mode: "cash" as PayMethod, amount: String(rest) }] : [])]);
    setGiftCode(null);
    toast.success(`Gift card ${g.code}: ${inr(g.balance)} balance`);
  }

  function comp() {
    setDiscPct(true);
    setDisc("100");
    setReason("Complimentary");
  }

  async function save(andPrint: boolean) {
    if (!lines.length) return toast.error("Add at least one item");
    if (split && Math.abs(left) > 0.05) return toast.error(left > 0 ? `${inr(left)} still to pay` : `Payments are ${inr(-left)} more than the bill`);
    if (payments.some((p) => p.mode === "due") && customer.phone.replace(/\D/g, "").length < 10) return toast.error("Add the customer's mobile number to give credit");
    if (customer.gstin && !isGstin(customer.gstin)) return toast.error("Check the customer's GSTIN (15 characters)");
    if (type === "delivery" && !customer.phone.trim()) return toast.error("Add the customer's mobile number for delivery");
    if (discount - memberAmt > 0.005 && !can("discount")) return toast.error("You are not allowed to give discounts");
    const wallet = payments.filter((p) => p.mode === "wallet").reduce((a, p) => a + p.amount, 0);
    if (wallet > 0 && wallet > (found?.wallet ?? 0) + 0.005) return toast.error(`The wallet has only ${inr(found?.wallet ?? 0)}`);
    if (payments.some((p) => p.mode === "wallet" || p.mode === "gift") && typeof navigator !== "undefined" && !navigator.onLine) return toast.error("Wallet and gift card payments need internet");
    setSaving(andPrint ? "print" : "save");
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
      const draft: BillDraft = {
        customer_name: customer.name.trim(), customer_phone: customer.phone.trim(), customer_gstin: customer.gstin.trim().toUpperCase(),
        lines, subtotal: bill.subtotal, discount: bill.discount, tax: bill.tax, total: bill.total,
        payment_mode: modeOf(payments), payments,
        order_type: type, table_label: ctx.tableLabel ?? null, source: src?.name ?? "",
        service_charge: bill.service_charge, packaging: bill.packaging, delivery_charge: bill.delivery_charge, round_off: bill.round_off,
        cgst: bill.cgst, sgst: bill.sgst, igst: bill.igst, tax_breakup: bill.tax_breakup, tax_inclusive: !!s.taxInclusive,
        discount_reason: [memberAmt > 0 && plan ? `Member ${plan.name} ${plan.discount}%` : "", reason.trim(), pointsUsed ? `${pointsUsed} points` : ""].filter(Boolean).join(" + "),
        coupon_code: cp.amount > 0 ? coupon?.code ?? "" : "", points_redeemed: pointsUsed, note: note.trim(), commission,
      };
      const { invoices, offline } = await saveBillsOrQueue(store.id, [draft], ctx.orderIds ?? []);
      if (offline) toast.success("No internet: bill saved on this device. It uploads by itself.");
      if (andPrint) {
        for (const inv of invoices) await printBill(store, inv, { fallback: () => systemPrint(store, inv, false) });
      }
      setMemberOn(true); setGiftCode(null);
      setDisc(""); setReason(""); setCoupon(null); setCouponText(""); setRedeem(false); setSplit(null); setTendered(""); setNote(""); setNoService(false);
      setCustomer({ name: "", phone: "", gstin: "" }); setShowCustomer(false); setMode(ctx.source ? "online" : "cash");
      if (!offline) autoWhatsapp(store, invoices);
      onSaved(invoices, { offline, printed: !!print });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving("");
    }
  }

  const sources = s.sources ?? [];

  return (
    <div className="space-y-3 text-sm" data-testid="checkout">
      {pickType && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-mist p-1" data-testid="order-type">
          {ORDER_TYPES.map((t) => (
            <button key={t.id} type="button" onClick={() => setType(t.id)} className={cn("rounded-lg py-1.5 text-xs font-bold", type === t.id ? "bg-white text-zpurple shadow-sm" : "text-ink/55")} data-testid={`type-${t.id}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="bill-source">
          <span className="text-xs font-semibold text-ink/50">Channel</span>
          {[{ id: "", name: "Own" }, ...sources].map((x) => (
            <button key={x.id} type="button" onClick={() => { setSource(x.id); setMode(x.id ? "online" : "cash"); setSplit(null); }} className={cn("rounded-full px-2.5 py-1 text-xs font-bold", source === x.id ? "bg-ink text-white" : "bg-white ring-1 ring-ink/10 text-ink/60")}>
              {x.name}
            </button>
          ))}
        </div>
      )}

      {/* Totals */}
      <div className="space-y-1.5">
        <Row label="Subtotal" value={inr(bill.subtotal)} />
        {can("discount") && (
          <div className="flex items-center justify-between gap-2 text-ink/60">
            <span className="flex items-center gap-1">Discount
              <button type="button" onClick={() => setDiscPct(!discPct)} className="rounded-md bg-mist px-1.5 py-0.5 text-[11px] font-bold text-ink/70" aria-label="Rupees or percent" data-testid="disc-kind">{discPct ? "%" : "₹"}</button>
            </span>
            <Input className="h-9 w-24 text-right" type="number" inputMode="decimal" min="0" placeholder="0" value={disc} onChange={(e) => setDisc(e.target.value)} data-testid="bill-discount" />
          </div>
        )}
        {manual > 0 && <Input className="h-8 text-xs" placeholder="Reason for discount (shows on the bill)" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="disc-reason" />}
        {memberAmt > 0 && plan && <Row label={`Member ${plan.name} (${plan.discount}%)`} value={`-${inr(memberAmt)}`} onRemove={() => setMemberOn(false)} />}
        {cp.amount > 0 && <Row label={`Coupon ${coupon?.code}`} value={`-${inr(cp.amount)}`} onRemove={() => setCoupon(null)} />}
        {pointsUsed > 0 && <Row label={`${pointsUsed} points`} value={`-${inr(pointsUsed * pointValue)}`} />}
        {bill.service_charge > 0 && <Row label={`Service charge (${s.serviceCharge}%)`} value={inr(bill.service_charge)} onRemove={() => setNoService(true)} />}
        {noService && Number(s.serviceCharge) > 0 && type === "dine_in" && (
          <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => setNoService(false)}>+ Add service charge back</button>
        )}
        {bill.packaging > 0 && <Row label="Packaging" value={inr(bill.packaging)} />}
        {bill.delivery_charge > 0 && <Row label="Delivery" value={inr(bill.delivery_charge)} />}
        {bill.tax_breakup.filter((t) => t.tax > 0).map((t) => (
          <Row key={t.rate} label={`GST ${t.rate}%${interState ? " (IGST)" : ""}${s.taxInclusive ? " incl." : ""}`} value={inr(t.tax)} />
        ))}
        {bill.round_off !== 0 && <Row label="Round off" value={`${bill.round_off > 0 ? "+" : "-"}${inr(Math.abs(bill.round_off))}`} />}
        <div className="flex justify-between border-t border-ink/5 pt-2 font-display text-2xl font-bold"><span>Total</span><span className="text-gradient tabular-nums" data-testid="checkout-total">{inr(bill.total)}</span></div>
        {commission > 0 && <p className="text-right text-[11px] text-ink/45">{src?.name} commission ~{inr(commission)} · you get ~{inr(bill.total - commission)}</p>}
      </div>

      {/* Extras */}
      <div className="flex flex-wrap gap-1.5">
        {!showCustomer && (
          <Chip icon={UserRound} onClick={() => setShowCustomer(true)} testid="add-customer">Customer</Chip>
        )}
        {can("discount") && !coupon && (
          <span className="flex items-center gap-1">
            <Input className="h-8 w-24 text-xs uppercase" placeholder="Coupon" value={couponText} onChange={(e) => setCouponText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyCoupon())} data-testid="coupon-code" />
            <Chip icon={Ticket} onClick={applyCoupon} testid="coupon-apply">Apply</Chip>
          </span>
        )}
        {can("discount") && <Chip icon={Gift} onClick={comp} testid="complimentary">Free</Chip>}
        {plan && !memberOn && <Chip icon={BadgePercent} onClick={() => setMemberOn(true)} testid="member-on">Member {plan.discount}%</Chip>}
        {(found?.wallet ?? 0) > 0 && <Chip icon={Wallet} onClick={payFromWallet} testid="use-wallet">Wallet {inr(found!.wallet!)}</Chip>}
        {giftCode === null ? (
          <Chip icon={IdCard} onClick={() => setGiftCode("")} testid="gift-open">Gift card</Chip>
        ) : (
          <span className="flex items-center gap-1">
            <Input autoFocus className="h-8 w-28 text-xs uppercase" placeholder="Card code" value={giftCode} onChange={(e) => setGiftCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyGift())} data-testid="gift-code" />
            <Chip icon={IdCard} onClick={applyGift} testid="gift-apply">Use</Chip>
          </span>
        )}
        {canRedeem && (
          <Chip icon={Star} on={redeem} onClick={() => setRedeem(!redeem)} testid="redeem-points">{redeem ? "Points used" : `Use ${found!.points} pts`}</Chip>
        )}
      </div>

      {showCustomer && (
        <div className="space-y-2 rounded-2xl bg-mist/70 p-2.5" data-testid="customer-box">
          <div className="grid grid-cols-2 gap-2">
            <Input type="tel" inputMode="tel" placeholder="Mobile no." value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} data-testid="cust-phone" />
            <Input placeholder="Name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} data-testid="cust-name" />
          </div>
          {found && (
            <p className="text-xs text-ink/60" data-testid="cust-found">
              {found.visits} visit{found.visits === 1 ? "" : "s"} · spent {inr(found.spent)}
              {found.points > 0 && <> · <b className="text-zpurple">{found.points} pts</b></>}
              {found.due > 0 && <> · <b className="text-red-600">owes {inr(found.due)}</b></>}
              {(found.wallet ?? 0) > 0 && <> · wallet <b className="text-emerald-700">{inr(found.wallet!)}</b></>}
              {plan && <> · <b className="text-zpurple">{plan.name} member</b></>}
            </p>
          )}
          {showGst ? (
            <Input placeholder="Customer GSTIN (B2B bill)" className="uppercase" value={customer.gstin} onChange={(e) => setCustomer({ ...customer, gstin: e.target.value })} data-testid="cust-gstin" />
          ) : (
            <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => setShowGst(true)}>+ Business customer (GSTIN)</button>
          )}
        </div>
      )}

      {/* Payment */}
      {split ? (
        <div className="space-y-2 rounded-2xl border border-ink/10 p-2.5" data-testid="split-pay">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wide text-ink/50">Split payment</p>
            <button type="button" className="text-xs font-semibold text-ink/50" onClick={() => setSplit(null)}>One method</button>
          </div>
          {split.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              {p.mode === "gift" ? (
                <span className="flex h-9 items-center rounded-lg bg-mist px-2 text-xs font-semibold">Gift {p.ref}</span>
              ) : (
                <select className="h-9 rounded-lg border border-ink/10 bg-white px-2 text-sm" value={p.mode} onChange={(e) => setSplit(split.map((x, j) => (j === i ? { ...x, mode: e.target.value as PayMethod } : x)))}>
                  {PAY_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  {(found?.wallet ?? 0) > 0 && <option value="wallet">Wallet</option>}
                </select>
              )}
              <Input className="h-9 flex-1 text-right" type="number" inputMode="decimal" value={p.amount} onChange={(e) => setSplit(split.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} data-testid="split-amount" />
              <button type="button" onClick={() => setSplit(split.filter((_, j) => j !== i))} className="p-1.5 text-ink/35 hover:text-red-500" aria-label="Remove"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <div className="flex items-center justify-between text-xs">
            <button type="button" className="font-semibold text-zpurple" onClick={() => setSplit([...split, { mode: "upi", amount: left > 0 ? String(left) : "" }])}><Plus className="inline size-3" /> Add payment</button>
            <span className={cn("font-bold", Math.abs(left) < 0.05 ? "text-emerald-600" : "text-red-600")}>{Math.abs(left) < 0.05 ? "Fully paid ✓" : left > 0 ? `${inr(left)} left` : `${inr(-left)} too much`}</span>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-5 gap-1.5">
            {PAY_MODES.filter((m) => m.id !== "online" || sources.length > 0).map(({ id, icon: Icon, label }) => (
              <button key={id} type="button" onClick={() => setMode(id)} className={cn("flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold transition", mode === id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")} data-testid={`pay-${id}`}>
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            {mode === "cash" ? (
              <span className="flex items-center gap-2 text-xs text-ink/55">
                Given
                <Input className="h-8 w-20 text-right" type="number" inputMode="decimal" placeholder="₹" value={tendered} onChange={(e) => setTendered(e.target.value)} data-testid="cash-given" />
                {change > 0 && <b className="text-emerald-700" data-testid="cash-change">Return {inr(change)}</b>}
              </span>
            ) : mode === "due" ? (
              <span className="text-xs text-amber-700">Added to the customer&apos;s account (needs mobile no.)</span>
            ) : <span />}
            <button type="button" className="shrink-0 text-xs font-semibold text-zpurple" onClick={() => setSplit([{ mode, amount: String(bill.total) }, { mode: mode === "cash" ? "upi" : "cash", amount: "" }])} data-testid="split-open">
              <Wallet className="inline size-3.5" /> Split payment
            </button>
          </div>
        </>
      )}

      <Input className="h-8 text-xs" placeholder="Note on the bill (optional)" value={note} onChange={(e) => setNote(e.target.value)} />

      {bt ? (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button size="lg" className="w-full" onClick={() => save(true)} loading={saving === "print"} disabled={!!saving || !lines.length} data-testid="save-print">
            <Printer className="size-4" /> Save & print · {inr(bill.total)}
          </Button>
          <Button size="lg" variant="secondary" onClick={() => save(false)} loading={saving === "save"} disabled={!!saving || !lines.length} data-testid="save-bill">Save</Button>
        </div>
      ) : (
        <Button size="lg" className="w-full" onClick={() => save(false)} loading={saving === "save"} disabled={!!saving || !lines.length} data-testid="save-bill">
          <ReceiptIcon className="size-4" /> Save bill · {inr(bill.total)}
        </Button>
      )}
      {discPct && Number(disc) >= 100 && <p className="flex items-center gap-1 text-[11px] text-ink/50"><Percent className="size-3" /> Complimentary bill: total is ₹0, kept for your records.</p>}
    </div>
  );
}

function Row({ label, value, onRemove }: { label: string; value: string; onRemove?: () => void }) {
  return (
    <div className="flex items-center justify-between text-ink/60">
      <span className="flex items-center gap-1">
        {label}
        {onRemove && <button type="button" onClick={onRemove} className="rounded p-0.5 text-ink/35 hover:text-red-500" aria-label={`Remove ${label}`}><X className="size-3" /></button>}
      </span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Chip({ icon: Icon, children, onClick, on, testid }: { icon: typeof Banknote; children: React.ReactNode; onClick: () => void; on?: boolean; testid?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ring-1 transition", on ? "bg-zpurple text-white ring-zpurple" : "bg-white text-ink/65 ring-ink/10 hover:text-zpurple")} data-testid={testid}>
      <Icon className="size-3.5" /> {children}
    </button>
  );
}
