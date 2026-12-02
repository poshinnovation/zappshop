"use client";

import { Check, Crown, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, errMsg, Field, Input, PageHeader, Select, toast } from "@/components/ui";
import { updateStore, uploadImage } from "@/lib/api";
import type { BusinessType, PlanId } from "@/lib/types";
import { buyPlan, cancelAutopay, getAutopay } from "@/lib/billing";
import { useAsync } from "@/lib/hooks";
import { OFFER, offerPrice, useOffer } from "@/lib/offer";
import { activePlan, BUSINESS_TYPES, cn, daysLeft, PLANS } from "@/lib/utils";

export default function SettingsPage() {
  const { me, store, refreshStore } = useStore();
  const [buying, setBuying] = useState<string | null>(null);
  const { data: autopay, reload: reloadAutopay } = useAsync(() => getAutopay(store.id), [store.id]);
  const autoOn = !!autopay && (autopay.status === "active" || autopay.status === "authenticated");
  const autoStopped = !!autopay && (autopay.status === "halted" || autopay.status === "pending");
  const current = activePlan(store);
  const expired = store.plan !== "free" && current === "free";
  const left = daysLeft(store.plan_expires_at);

  async function pay(plan: PlanId, auto: boolean) {
    setBuying(`${plan}-${auto ? "auto" : "once"}`);
    try {
      const r = await buyPlan(store, plan, me.full_name, auto);
      if (r) {
        await Promise.all([refreshStore(), reloadAutopay()]);
        toast.success(`${PLANS[r.plan].name} plan active until ${new Date(r.expires_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}${auto ? " · autopay on" : ""}`);
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBuying(null);
    }
  }

  async function stopAutopay() {
    if (!window.confirm("Turn off autopay? Your plan stays on until its end date, and you won’t be charged again.")) return;
    setBuying("cancel");
    try {
      await cancelAutopay(store.id);
      await reloadAutopay();
      toast.success("Autopay turned off");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBuying(null);
    }
  }
  const offer = useOffer();
  const [f, setF] = useState({ name: store.name, slug: store.slug, phone: store.phone, address: store.address, tax_rate: String(store.tax_rate), upi_id: store.upi_id, business_type: store.business_type });
  const [saving, setSaving] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);

  async function setUpiQr(file: File | null) {
    setQrBusy(true);
    try {
      const url = file ? await uploadImage(store.id, file) : "";
      await updateStore(store.id, { design: { ...store.design, upiQr: url } });
      await refreshStore();
      toast.success(file ? "UPI QR saved" : "UPI QR removed");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setQrBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateStore(store.id, { ...f, tax_rate: Number(f.tax_rate) || 0, business_type: f.business_type as BusinessType });
      await refreshStore();
      toast.success("Settings saved");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Store details, tax and your subscription." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Store name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="Business type">
                <Select value={f.business_type} onChange={(e) => setF({ ...f, business_type: e.target.value as BusinessType })}>
                  {BUSINESS_TYPES.map((b) => <option key={b.id} value={b.id}>{b.emoji} {b.label}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Store link" hint="Lowercase letters, numbers and dashes. Changing it breaks printed QR codes.">
              <div className="flex items-center overflow-hidden rounded-xl border border-ink/10 focus-within:border-zpurple/60">
                <span className="bg-mist px-3 py-2.5 text-sm text-ink/50">/s/</span>
                <input className="h-10 flex-1 px-2 text-sm outline-none" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} />
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 …" /></Field>
              <Field label="UPI ID" hint="Customers get a pay QR with the bill amount filled in"><Input value={f.upi_id} onChange={(e) => setF({ ...f, upi_id: e.target.value })} placeholder="yourname@upi" /></Field>
            </div>
            <Field label="Or upload your UPI QR" hint="Only needed if you don’t have a UPI ID. Customers scan it and type the amount.">
              <div className="flex items-center gap-3">
                {store.design.upiQr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={store.design.upiQr} alt="Your UPI QR" className="size-20 rounded-xl object-contain ring-1 ring-ink/10" />
                ) : (
                  <span className="grid size-20 place-items-center rounded-xl border-2 border-dashed border-zpurple-soft text-zpurple"><ImagePlus className="size-6" /></span>
                )}
                <label className={cn("cursor-pointer rounded-xl border border-ink/10 px-3 py-2 text-sm font-semibold hover:bg-mist", qrBusy && "pointer-events-none opacity-50")}>
                  {qrBusy ? "Saving…" : store.design.upiQr ? "Change" : "Upload QR photo"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && setUpiQr(e.target.files[0])} />
                </label>
                {store.design.upiQr && (
                  <button type="button" onClick={() => setUpiQr(null)} className="rounded-lg p-2 text-ink/40 hover:bg-red-50 hover:text-red-500" title="Remove UPI QR"><Trash2 className="size-4" /></button>
                )}
              </div>
            </Field>
            <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
            <Field label="Tax / GST %"><Input type="number" min="0" max="50" step="0.01" className="max-w-32" value={f.tax_rate} onChange={(e) => setF({ ...f, tax_rate: e.target.value })} /></Field>
            <Button type="submit" loading={saving}>Save settings</Button>
          </form>
        </Card>

        <Card className="h-fit">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Subscription</h2>
            <Badge tone={current === "free" ? "gray" : "purple"}><Crown className="size-3" /> {PLANS[current].name}</Badge>
          </div>
          {expired ? (
            <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800" data-testid="plan-expired">
              Your {PLANS[store.plan].name} plan ended on {new Date(store.plan_expires_at!).toLocaleDateString("en-IN", { dateStyle: "medium" })}. Renew to get its features back.
            </p>
          ) : (
            store.plan_expires_at &&
            current !== "free" && (
              <p className={cn("mt-1 text-sm", left <= 5 ? "font-semibold text-amber-700" : "text-ink/50")} data-testid="plan-until">
                Active until {new Date(store.plan_expires_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                {left <= 5 && ` · ${left} day${left === 1 ? "" : "s"} left`}
              </p>
            )
          )}
          {autoOn && autopay && (
            <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4" data-testid="autopay-on">
              <p className="flex items-center gap-2 text-sm font-bold text-emerald-800"><RefreshCw className="size-4" /> Autopay is on</p>
              <p className="mt-1 text-sm text-emerald-900/70">
                {PLANS[autopay.plan].name} · ₹{autopay.amount.toLocaleString("en-IN")}/month by UPI AutoPay or card.
                {store.plan_expires_at && ` Next charge around ${new Date(store.plan_expires_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}.`} You get a notice before every charge.
              </p>
              <Button size="sm" variant="outline" className="mt-3" loading={buying === "cancel"} onClick={stopAutopay}>Turn off autopay</Button>
            </div>
          )}
          {autoStopped && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
              Autopay stopped because a payment didn’t go through. Pay once or turn autopay on again below.
            </p>
          )}
          <div className="mt-4 space-y-3">
            {(Object.keys(PLANS) as PlanId[]).map((id) => (
              <div key={id} data-testid={`plan-${id}`} className={cn("rounded-2xl border p-4", current === id ? "border-zpurple bg-zpink-50/60" : "border-ink/10")}>
                <div className="flex items-center justify-between">
                  <p className="font-bold">{PLANS[id].name}</p>
                  {offer.active && PLANS[id].price > 0 ? (
                    <p className="text-right font-display font-bold">
                      <span className="mr-1.5 text-xs font-semibold text-ink/40 line-through">₹{PLANS[id].price.toLocaleString("en-IN")}</span>
                      <span className="text-zpurple">₹{offerPrice(PLANS[id].price).toLocaleString("en-IN")}</span>
                      <span className="text-xs font-medium text-ink/45">/mo</span>
                      <span className="ml-1.5 rounded-full bg-zpink px-1.5 py-0.5 text-[10px] font-extrabold text-white">{OFFER.percent}% OFF</span>
                    </p>
                  ) : (
                    <p className="font-display font-bold">₹{PLANS[id].price.toLocaleString("en-IN")}<span className="text-xs font-medium text-ink/45">/mo</span></p>
                  )}
                </div>
                <ul className="mt-2 space-y-1">
                  {PLANS[id].features.slice(0, 3).map((x) => (
                    <li key={x} className="flex items-center gap-1.5 text-xs text-ink/60"><Check className="size-3 text-zpink" /> {x}</li>
                  ))}
                </ul>
                {id !== "free" && !autoOn && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Button
                      size="sm"
                      data-testid={`autopay-${id}`}
                      loading={buying === `${id}-auto`}
                      disabled={buying !== null && buying !== `${id}-auto`}
                      onClick={() => pay(id, true)}
                    >
                      <RefreshCw className="size-3.5" /> {current === id ? "Turn on autopay" : `${current === "free" ? "Upgrade" : "Switch"} · autopay`}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid={`once-${id}`}
                      loading={buying === `${id}-once`}
                      disabled={buying !== null && buying !== `${id}-once`}
                      onClick={() => pay(id, false)}
                    >
                      {current === id ? "Renew once (30 days)" : "Pay once (30 days)"}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-mist p-3 text-xs text-ink/55">
            <b>Autopay:</b> approve once in your UPI app (GPay, PhonePe, Paytm) or with your card, and the plan renews every month by itself. You get a notice before each charge and can turn it off any time.
            {offer.active && ` During the launch offer your first month is ₹${offerPrice(PLANS.starter.price)} (Starter) or ₹${offerPrice(PLANS.pro.price)} (Pro); after that the normal monthly price applies.`}
            <br />
            <b>Pay once:</b> UPI, card or net banking for 30 days, no auto-charge. Renewing the same plan adds 30 days to your end date; switching plans starts a fresh 30 days.
            See our <a className="underline" href="/refund-policy">refund policy</a>.
          </p>
        </Card>
      </div>
    </div>
  );
}
