"use client";

import { ImagePlus, Store as StoreIcon, Trash2 } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { OpsCard } from "@/components/portal/OpsCard";
import { ConnectCard, FeaturesCard, GstCard, IntegrationsCard, OffersCard, OutletsCard } from "@/components/portal/PosSettings";
import { SubscriptionCard } from "@/components/portal/SubscriptionCard";
import { Button, Card, CardFooter, CardHeader, errMsg, Field, Input, PageHeader, Select, toast } from "@/components/ui";
import { updateStore, uploadImage } from "@/lib/api";
import type { BusinessType } from "@/lib/types";
import { BUSINESS_TYPES, cn } from "@/lib/utils";

export default function SettingsPage() {
  const { me, store, refreshStore } = useStore();
  const [f, setF] = useState({ name: store.name, slug: store.slug, phone: store.phone, address: store.address, upi_id: store.upi_id, business_type: store.business_type });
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
      await updateStore(store.id, { ...f, business_type: f.business_type as BusinessType });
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
      <PageHeader title="Settings" subtitle="Store details, GST & billing, features, outlets, integrations and your subscription." />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
        <Card>
          <CardHeader icon={<StoreIcon />} title="Store details" subtitle="Your shop’s name, link, contact and how customers pay you." />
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
            <CardFooter><Button type="submit" loading={saving}>Save store details</Button></CardFooter>
          </form>
        </Card>
        <GstCard />
        <FeaturesCard />
        <OffersCard />
        <ConnectCard />
        <IntegrationsCard />
        </div>

        <div className="space-y-6 xl:sticky xl:top-6">
          <SubscriptionCard store={store} ownerName={me.full_name} onChanged={refreshStore} />
          <OpsCard store={store} onSaved={refreshStore} />
          <OutletsCard />
        </div>
      </div>
    </div>
  );
}
