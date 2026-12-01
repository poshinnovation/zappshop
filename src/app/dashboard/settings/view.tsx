"use client";

import { Check, Crown, ImagePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, errMsg, Field, Input, PageHeader, Select, toast } from "@/components/ui";
import { updateStore, uploadImage } from "@/lib/api";
import type { BusinessType, PlanId } from "@/lib/types";
import { OFFER, offerPrice, useOffer } from "@/lib/offer";
import { BUSINESS_TYPES, cn, PLANS } from "@/lib/utils";

export default function SettingsPage() {
  const { store, refreshStore } = useStore();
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
            <Badge tone="purple"><Crown className="size-3" /> {PLANS[store.plan].name}</Badge>
          </div>
          {store.plan_expires_at && <p className="mt-1 text-sm text-ink/50">Renews on {new Date(store.plan_expires_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</p>}
          <div className="mt-4 space-y-3">
            {(Object.keys(PLANS) as PlanId[]).map((id) => (
              <div key={id} className={cn("rounded-2xl border p-4", store.plan === id ? "border-zpurple bg-zpink-50/60" : "border-ink/10")}>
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
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-mist p-3 text-xs text-ink/55">Online payment for upgrades (Razorpay) is the next step. For now, plans are changed by the ZappShop admin.</p>
        </Card>
      </div>
    </div>
  );
}
