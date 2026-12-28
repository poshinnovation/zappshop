"use client";

import { Building2, Clock, Copy, CreditCard, KeyRound, MessageCircle, Plus, Receipt, SlidersHorizontal, Trash2, Webhook } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { Button, Card, CardFooter, CardHeader, errMsg, Field, Input, Select, Textarea, toast, Toggle } from "@/components/ui";
import { createStore, listCategories, setCurrentStore, updateStore } from "@/lib/api";
import { DAYS } from "@/lib/pricing";
import { GST_RATES, isGstin } from "@/lib/gst";
import { useAsync } from "@/lib/hooks";
import { copyMenu, getSecrets, getShopKeys, newApiKey, revokeApiKey, saveShopKeys, saveWebhook, type ShopKeys } from "@/lib/pos";
import type { BusinessType, HappyHour, MembershipPlan, OrderSource, StoreSettings } from "@/lib/types";
import { BUSINESS_TYPES, cn } from "@/lib/utils";

const nOr = (s: string, d = 0) => (s.trim() === "" ? d : Number(s) || 0);

/** GST registration, charges, rounding and the bill footer. */
export function GstCard() {
  const { store, refreshStore } = useStore();
  const st = store.settings ?? {};
  const [f, setF] = useState({
    gstin: st.gstin ?? "", legalName: st.legalName ?? "", fssai: st.fssai ?? "", tax: String(store.tax_rate), inclusive: !!st.taxInclusive, interState: !!st.interState,
    service: String(st.serviceCharge ?? ""), packaging: String(st.packagingCharge ?? ""), delivery: String(st.deliveryCharge ?? ""), minDelivery: String(st.minDelivery ?? ""),
    roundOff: !!st.roundOff, footer: st.billFooter ?? "", hideBranding: !!st.hideBranding, city: st.city ?? "", pin: st.pin ?? "",
  });
  const [saving, setSaving] = useState(false);
  const registered = f.gstin.trim() !== "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (registered && !isGstin(f.gstin)) return toast.error("GSTIN must be 15 characters, like 07ABCDE1234F1Z5");
    setSaving(true);
    try {
      const settings: StoreSettings = {
        ...st, gstin: f.gstin.trim().toUpperCase(), legalName: f.legalName.trim(), fssai: f.fssai.trim(), taxInclusive: f.inclusive, interState: f.interState,
        serviceCharge: nOr(f.service), packagingCharge: nOr(f.packaging), deliveryCharge: nOr(f.delivery), minDelivery: nOr(f.minDelivery),
        roundOff: f.roundOff, billFooter: f.footer.trim(), hideBranding: f.hideBranding, city: f.city.trim(), pin: f.pin.replace(/\D/g, "").slice(0, 6),
      };
      // GST shops must keep every bill: switch "Don't keep daily data" off.
      const design = registered && store.design.keepRecords === false ? { ...store.design, keepRecords: true } : store.design;
      await updateStore(store.id, { settings, tax_rate: nOr(f.tax), design });
      await refreshStore();
      toast.success("GST & billing saved");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader icon={<Receipt />} title="GST & billing" subtitle="Registered for GST? Add your GSTIN: bills become tax invoices with CGST/SGST (or IGST) and HSN. Not registered? Leave it empty and set GST to 0." />
      <form onSubmit={save} className="space-y-4" data-testid="gst-form">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="GSTIN" hint="Empty = not registered for GST">
            <Input className="uppercase" maxLength={15} value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value })} placeholder="07ABCDE1234F1Z5" data-testid="gstin" />
          </Field>
          <Field label="Default GST %" hint="Items without their own GST % use this">
            <Select value={GST_RATES.includes(Number(f.tax) as (typeof GST_RATES)[number]) ? f.tax : "custom"} onChange={(e) => e.target.value !== "custom" && setF({ ...f, tax: e.target.value })} data-testid="default-gst">
              {GST_RATES.map((r) => <option key={r} value={String(r)}>{r}%{r === 5 ? " (restaurants)" : r === 18 ? " (most goods & services)" : ""}</option>)}
              <option value="custom">Other…</option>
            </Select>
          </Field>
        </div>
        {!GST_RATES.includes(Number(f.tax) as (typeof GST_RATES)[number]) && (
          <Field label="Other GST %"><Input type="number" min="0" max="50" step="0.01" className="max-w-32" value={f.tax} onChange={(e) => setF({ ...f, tax: e.target.value })} /></Field>
        )}
        {registered && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Legal / business name" hint="As on your GST certificate"><Input value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} /></Field>
            <Field label="FSSAI licence no." hint="Food businesses (optional)"><Input value={f.fssai} onChange={(e) => setF({ ...f, fssai: e.target.value })} /></Field>
            <Field label="City" hint="For GST e-invoices"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="PIN code" hint="For GST e-invoices"><Input inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} /></Field>
          </div>
        )}
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-mist/60 p-4">
          <Toggle checked={f.inclusive} onChange={(v) => setF({ ...f, inclusive: v })} label="My prices already include GST (MRP / retail)" />
          {registered && <Toggle checked={f.interState} onChange={(v) => setF({ ...f, interState: v })} label="I mostly sell to other states (IGST instead of CGST + SGST)" />}
          <Toggle checked={f.roundOff} onChange={(v) => setF({ ...f, roundOff: v })} label="Round bill totals to the nearest rupee" />
        </div>
        <p className="pt-2 text-xs font-bold uppercase tracking-wide text-ink/50">Extra charges</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Service charge % (dine-in)" hint="Optional. Staff can remove it on a bill"><Input type="number" min="0" max="25" step="0.5" value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="0" /></Field>
          <Field label="Packaging charge ₹" hint="Takeaway and delivery orders"><Input type="number" min="0" step="1" value={f.packaging} onChange={(e) => setF({ ...f, packaging: e.target.value })} placeholder="0" /></Field>
          <Field label="Delivery charge ₹" hint="Added to delivery orders"><Input type="number" min="0" step="1" value={f.delivery} onChange={(e) => setF({ ...f, delivery: e.target.value })} placeholder="0" /></Field>
          <Field label="Minimum order for delivery ₹" hint="Smaller delivery orders are refused"><Input type="number" min="0" step="1" value={f.minDelivery} onChange={(e) => setF({ ...f, minDelivery: e.target.value })} placeholder="0" /></Field>
        </div>
        <p className="pt-2 text-xs font-bold uppercase tracking-wide text-ink/50">Printed bill</p>
        <Field label="Message at the bottom of bills"><Textarea rows={2} value={f.footer} onChange={(e) => setF({ ...f, footer: e.target.value })} placeholder="Thank you! Visit again" /></Field>
        <Toggle checked={f.hideBranding} onChange={(v) => setF({ ...f, hideBranding: v })} label="Hide “Powered by ZappShop” on bills" />
        <CardFooter><Button type="submit" loading={saving} data-testid="gst-save">Save GST & billing</Button></CardFooter>
      </form>
    </Card>
  );
}

/** Loyalty points, aggregator channels, kitchen sections and website extras. */
export function FeaturesCard() {
  const { store, refreshStore } = useStore();
  const st = store.settings ?? {};
  const [lo, setLo] = useState({ enabled: !!st.loyalty?.enabled, earn: String(st.loyalty?.earnPer100 ?? 5), value: String(st.loyalty?.pointValue ?? 1), min: String(st.loyalty?.minRedeem ?? 50) });
  const [sources, setSources] = useState<OrderSource[]>(st.sources ?? []);
  const [stations, setStations] = useState((st.stations ?? []).join(", "));
  const [web, setWeb] = useState({ takeaway: !!st.takeaway, delivery: !!st.delivery, callWaiter: !!st.callWaiter, reservations: !!st.reservations, feedback: st.feedback !== false });
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const settings: StoreSettings = {
        ...st,
        loyalty: { enabled: lo.enabled, earnPer100: nOr(lo.earn), pointValue: nOr(lo.value, 1), minRedeem: nOr(lo.min) },
        sources: sources.filter((x) => x.name.trim()).map((x) => ({ id: x.id || x.name.trim().toLowerCase().replace(/\W+/g, "-"), name: x.name.trim(), commission: Number(x.commission) || 0 })),
        stations: [...new Set(stations.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 10),
        ...web,
      };
      await updateStore(store.id, { settings });
      await refreshStore();
      toast.success("Saved");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader icon={<SlidersHorizontal />} title="Features" subtitle="Turn on what your shop uses." />
      <div className="space-y-5" data-testid="features-form">
        <section className="flex flex-col items-start gap-3">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/50">On your website / QR menu</p>
          <Toggle checked={web.takeaway} onChange={(v) => setWeb({ ...web, takeaway: v })} label="Takeaway orders (pick up)" />
          <Toggle checked={web.delivery} onChange={(v) => setWeb({ ...web, delivery: v })} label="Home delivery orders" />
          <Toggle checked={web.callWaiter} onChange={(v) => setWeb({ ...web, callWaiter: v })} label="“Call waiter / water / bill” buttons at tables" />
          <Toggle checked={web.reservations} onChange={(v) => setWeb({ ...web, reservations: v })} label="Table bookings from the website" />
          <Toggle checked={web.feedback} onChange={(v) => setWeb({ ...web, feedback: v })} label="Ask customers for a rating after their order" />
        </section>

        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/50">Loyalty points</p>
          <Toggle checked={lo.enabled} onChange={(v) => setLo({ ...lo, enabled: v })} label="Customers earn points on every bill (by mobile number)" />
          {lo.enabled && (
            <div className="grid grid-cols-3 gap-2">
              <Field label="Points per ₹100"><Input type="number" min="0" value={lo.earn} onChange={(e) => setLo({ ...lo, earn: e.target.value })} /></Field>
              <Field label="1 point = ₹"><Input type="number" min="0" step="0.01" value={lo.value} onChange={(e) => setLo({ ...lo, value: e.target.value })} /></Field>
              <Field label="Use from (points)"><Input type="number" min="0" value={lo.min} onChange={(e) => setLo({ ...lo, min: e.target.value })} /></Field>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/50">Order channels & commission</p>
          <p className="text-xs text-ink/50">Bill Swiggy / Zomato / other orders as their channel: reports then show the commission and what you should receive.</p>
          {sources.map((x, i) => (
            <div key={i} className="flex gap-2">
              <Input className="flex-1" value={x.name} placeholder="e.g. Swiggy" onChange={(e) => setSources(sources.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <Input className="w-24" type="number" min="0" max="60" step="0.5" value={x.commission} onChange={(e) => setSources(sources.map((y, j) => (j === i ? { ...y, commission: Number(e.target.value) } : y)))} aria-label="Commission %" />
              <span className="self-center text-xs text-ink/50">%</span>
              <button type="button" onClick={() => setSources(sources.filter((_, j) => j !== i))} className="rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove channel"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            {["Swiggy", "Zomato", "Magicpin", "Phone order"].filter((n) => !sources.some((x) => x.name === n)).map((n) => (
              <button key={n} type="button" className="rounded-lg bg-mist px-2.5 py-1.5 text-xs font-semibold text-ink/70 hover:text-zpurple" onClick={() => setSources([...sources, { id: n.toLowerCase().replace(/\W+/g, "-"), name: n, commission: n === "Phone order" ? 0 : 25 }])}>
                <Plus className="inline size-3" /> {n}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/50">Kitchen sections</p>
          <Input value={stations} onChange={(e) => setStations(e.target.value)} placeholder="e.g. Bar, Tandoor, Bakery" data-testid="stations" />
          <p className="text-xs text-ink/50">Comma separated. Give each dish a section in the menu; each kitchen screen / printer can show only its section.</p>
        </section>

      </div>
      <CardFooter><Button onClick={save} loading={saving} data-testid="features-save">Save features</Button></CardFooter>
    </Card>
  );
}

/** Add another outlet (branch) and copy a menu to it. */
export function OutletsCard() {
  const { store, outlets, access } = useStore();
  const owned = outlets.filter((o) => o.access.role === "owner");
  const [name, setName] = useState("");
  const [type, setType] = useState<BusinessType>(store.business_type);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState("");
  const [copying, setCopying] = useState<number | null>(null);
  if (access.role !== "owner") return null;

  async function add() {
    if (!name.trim()) return toast.error("Enter the outlet name");
    setBusy(true);
    try {
      const st = await createStore({ name: name.trim(), businessType: type });
      setCurrentStore(st.id);
      toast.success("Outlet created. Pick a plan for it to start taking orders.");
      location.assign(new URL("/dashboard", location.origin).href);
    } catch (e) {
      toast.error(errMsg(e));
      setBusy(false);
    }
  }
  async function copy() {
    if (!from) return;
    if (!confirm("Copy all categories and items from that outlet into this one? Items already here stay.")) return;
    setCopying(0);
    try {
      const n = await copyMenu(from, store.id, setCopying);
      toast.success(`${n} items copied`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setCopying(null);
    }
  }

  return (
    <Card>
      <CardHeader icon={<Building2 />} title="Outlets" subtitle="Run several branches from one login. Switch between them at the top. Each outlet has its own plan." />
      <ul className="mb-3 space-y-1 text-sm">
        {owned.map((o) => <li key={o.store.id} className={cn("rounded-lg px-2 py-1", o.store.id === store.id && "bg-zpink-50 font-bold text-zpurple")}>{o.store.name}</li>)}
      </ul>
      <div className="flex gap-2">
        <Input placeholder="New outlet name" value={name} onChange={(e) => setName(e.target.value)} data-testid="outlet-name" />
        <Select className="w-32" value={type} onChange={(e) => setType(e.target.value as BusinessType)}>
          {BUSINESS_TYPES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </Select>
      </div>
      <Button className="mt-2 w-full" variant="secondary" onClick={add} loading={busy} data-testid="outlet-add"><Plus className="size-4" /> Add outlet</Button>
      {owned.length > 1 && (
        <div className="mt-4 border-t border-ink/5 pt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Copy menu into {store.name}</p>
          <div className="flex gap-2">
            <Select value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">From outlet…</option>
              {owned.filter((o) => o.store.id !== store.id).map((o) => <option key={o.store.id} value={o.store.id}>{o.store.name}</option>)}
            </Select>
            <Button variant="outline" onClick={copy} disabled={!from || copying !== null}><Copy className="size-4" /> {copying !== null ? copying : "Copy"}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** API key and webhook for other software (accounting, delivery, own apps). */
export function IntegrationsCard() {
  const { store, access } = useStore();
  const sec = useAsync(() => getSecrets(store.id), [store.id]);
  const [key, setKey] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  if (access.role !== "owner") return null;
  const hook = url ?? sec.data?.webhook_url ?? "";
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      sec.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const base = typeof location !== "undefined" ? location.origin : "https://zappshop.com";
  return (
    <Card>
      <CardHeader icon={<KeyRound />} title="API & webhooks" subtitle="Connect your accounting, delivery or own software. Keep the key secret." />
      {sec.error && <p className="mb-2 text-xs text-red-600">{sec.error}</p>}
      <div className="space-y-2 text-sm">
        <p>API key: {sec.data?.has_key ? <b>…{sec.data.api_key_hint}</b> : <span className="text-ink/50">none</span>}</p>
        {key && (
          <div className="rounded-xl bg-amber-50 p-2 text-xs" data-testid="api-key">
            <p className="font-bold text-amber-800">Copy it now. It is shown only once.</p>
            <code className="break-all">{key}</code>
          </div>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" loading={busy} onClick={() => run(async () => setKey(await newApiKey(store.id)))} data-testid="api-new">{sec.data?.has_key ? "Make new key" : "Create API key"}</Button>
          {sec.data?.has_key && <Button size="sm" variant="outline" onClick={() => run(async () => { await revokeApiKey(store.id); setKey(""); })}>Turn off</Button>}
        </div>
        <details className="rounded-xl bg-mist p-2 text-xs text-ink/60">
          <summary className="cursor-pointer font-semibold">How to use the API</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap">{`GET ${base}/api/v1/orders?from=2026-01-01
GET ${base}/api/v1/invoices?from=…&to=…
GET ${base}/api/v1/menu   |  /store  |  /customers
POST ${base}/api/v1/orders  {"source":"Swiggy","external_id":"SW123","type":"delivery",
   "customer_name":"…","customer_phone":"…","address":"…",
   "lines":[{"code":"PZ1","qty":1,"price":299}]}   (new order → kitchen; same external_id twice = one order)
POST ${base}/api/v1/orders/<id>/status  {"status":"ready"}
POST ${base}/api/v1/items/<id>  {"available":false,"price":120}
Header: Authorization: Bearer <your key>`}</pre>
        </details>
      </div>
      <div className="mt-4 space-y-2 border-t border-ink/5 pt-4">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50"><Webhook className="size-4" /> Webhook</p>
        <p className="text-xs text-ink/50">We POST new orders, order status changes and new bills to this address.</p>
        <Input placeholder="https://your-server.com/zappshop" value={hook} onChange={(e) => setUrl(e.target.value)} data-testid="webhook-url" />
        {(secret || sec.data?.webhook_secret) && <p className="break-all text-[11px] text-ink/50">Signing secret: <code>{secret || sec.data?.webhook_secret}</code> · header X-ZappShop-Signature = HMAC-SHA256 of “event|id|timestamp”.</p>}
        <Button size="sm" variant="secondary" loading={busy} onClick={() => run(async () => { setSecret(await saveWebhook(store.id, hook)); toast.success(hook ? "Webhook saved" : "Webhook removed"); })} data-testid="webhook-save">Save webhook</Button>
      </div>
    </Card>
  );
}

/** The shop's own Razorpay (online payments, auto-confirmed) and WhatsApp Business (bills sent by themselves). */
export function ConnectCard() {
  const { store, refreshStore } = useStore();
  const st = store.settings ?? {};
  const keys = useAsync(() => getShopKeys(store.id), [store.id]);
  const [f, setF] = useState<Partial<ShopKeys> | null>(null);
  const [busy, setBusy] = useState("");
  const k = { ...(keys.data ?? {}), ...(f ?? {}) } as ShopKeys;
  const set = (x: Partial<ShopKeys>) => setF({ ...(f ?? {}), ...x });
  const hook = typeof window === "undefined" ? "" : `${location.origin}/api/pay/webhook`;

  async function save(kind: "pay" | "wa") {
    setBusy(kind);
    try {
      const part: Partial<ShopKeys> = kind === "pay" ? { rzp_key_id: k.rzp_key_id, rzp_key_secret: k.rzp_key_secret, rzp_webhook_secret: k.rzp_webhook_secret } : { wa_phone_id: k.wa_phone_id, wa_token: k.wa_token, wa_template: k.wa_template, wa_lang: k.wa_lang || "en" };
      await saveShopKeys(store.id, part);
      const on = kind === "pay" ? !!(k.rzp_key_id && k.rzp_key_secret && k.rzp_webhook_secret) : !!(k.wa_phone_id && k.wa_token && k.wa_template);
      await updateStore(store.id, { settings: { ...st, ...(kind === "pay" ? { onlinePay: on && st.onlinePay !== false } : { waAuto: on && st.waAuto !== false }) } });
      await refreshStore();
      toast.success("Saved");
      keys.reload();
      setF(null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
    <Card data-testid="connect-card">
      <CardHeader icon={<CreditCard />} title="Online payments (your Razorpay)" subtitle="Customers pay by UPI / card from their phone, or you show a payment QR. When the money arrives the bill is made and the table is cleared by itself. Money goes straight to your Razorpay account." />
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Key ID"><Input placeholder="rzp_live_…" value={k.rzp_key_id ?? ""} onChange={(e) => set({ rzp_key_id: e.target.value })} data-testid="rzp-id" /></Field>
          <Field label="Key secret"><Input type="password" value={k.rzp_key_secret ?? ""} onChange={(e) => set({ rzp_key_secret: e.target.value })} /></Field>
        </div>
        <Field label="Webhook secret" hint="Razorpay → Settings → Webhooks → Add: URL below, event payment_link.paid, any secret (type the same one here)">
          <Input type="password" value={k.rzp_webhook_secret ?? ""} onChange={(e) => set({ rzp_webhook_secret: e.target.value })} />
        </Field>
        <div className="flex gap-2"><Input readOnly value={hook} className="text-xs" /><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(hook); toast.success("Copied"); }}><Copy className="size-4" /></Button></div>
        {k.rzp_key_id && <Toggle checked={st.onlinePay !== false && !!st.onlinePay} onChange={async (v) => { await updateStore(store.id, { settings: { ...st, onlinePay: v } }); refreshStore(); }} label="Show “Pay online” to customers on the QR menu" />}
      </div>
      <CardFooter><Button onClick={() => save("pay")} loading={busy === "pay"} data-testid="rzp-save">Save Razorpay</Button></CardFooter>
    </Card>
    <Card>
      <CardHeader icon={<MessageCircle />} tone="green" title="WhatsApp bills (your WhatsApp Business)" subtitle={<>Bills go out by themselves from your own number (Meta WhatsApp Cloud API). In Meta Business → WhatsApp → Message templates, create a <b>Utility</b> template with 4 variables: {"{{1}}"} customer name, {"{{2}}"} shop name, {"{{3}}"} bill number, {"{{4}}"} amount. Meta charges per message.</>} />
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number ID"><Input value={k.wa_phone_id ?? ""} onChange={(e) => set({ wa_phone_id: e.target.value })} /></Field>
          <Field label="Permanent access token"><Input type="password" value={k.wa_token ?? ""} onChange={(e) => set({ wa_token: e.target.value })} /></Field>
          <Field label="Template name"><Input placeholder="bill_receipt" value={k.wa_template ?? ""} onChange={(e) => set({ wa_template: e.target.value })} /></Field>
          <Field label="Template language code"><Input placeholder="en" value={k.wa_lang ?? "en"} onChange={(e) => set({ wa_lang: e.target.value })} /></Field>
        </div>
        {k.wa_template && <Toggle checked={!!st.waAuto} onChange={async (v) => { await updateStore(store.id, { settings: { ...st, waAuto: v } }); refreshStore(); }} label="Send every bill with a mobile number automatically" />}
      </div>
      <CardFooter><Button onClick={() => save("wa")} loading={busy === "wa"}>Save WhatsApp</Button></CardFooter>
    </Card>
    </>
  );
}

/** Happy hours, menu timings, membership plans, Google reviews and the daily WhatsApp summary. */
export function OffersCard() {
  const { store, refreshStore } = useStore();
  const st = store.settings ?? {};
  const cats = useAsync(() => listCategories(store.id), [store.id]);
  const keys = useAsync(() => getShopKeys(store.id).catch(() => null), [store.id]);
  const [hh, setHh] = useState<HappyHour[]>(st.happyHours ?? []);
  const [hours, setHours] = useState<Record<string, { from: string; to: string }>>(st.catHours ?? {});
  const [plans, setPlans] = useState<MembershipPlan[]>(st.memberships ?? []);
  const [review, setReview] = useState(st.googleReview ?? "");
  const [sum, setSum] = useState(st.dailySummary ?? { on: false, template: "" });
  const [sumPhone, setSumPhone] = useState<string | null>(null);
  const shownPhone = sumPhone ?? keys.data?.summary_phone ?? "";
  const [saving, setSaving] = useState(false);
  const newId = () => Math.random().toString(36).slice(2, 10);

  async function save() {
    if (review.trim() && !/^https:\/\//.test(review.trim())) return toast.error("The Google review link starts with https://");
    if (sum.on && (shownPhone.replace(/\D/g, "").length < 10 || !sum.template.trim())) return toast.error("Daily summary: add your mobile number and the template name");
    setSaving(true);
    try {
      const settings: StoreSettings = {
        ...st,
        happyHours: hh.filter((h) => h.pct > 0 && h.from && h.to).map((h) => ({ ...h, name: h.name.trim() || "Happy hour", pct: Math.min(90, Number(h.pct) || 0) })),
        catHours: Object.fromEntries(Object.entries(hours).filter(([, w]) => w.from && w.to)),
        memberships: plans.filter((p) => p.name.trim()).map((p) => ({ ...p, name: p.name.trim(), price: Number(p.price) || 0, days: Math.max(1, Number(p.days) || 30), discount: Math.min(50, Number(p.discount) || 0) })),
        googleReview: review.trim(),
        dailySummary: { on: sum.on, template: sum.template.trim() },
      };
      if (sumPhone !== null) await saveShopKeys(store.id, { summary_phone: sumPhone.replace(/\D/g, "").slice(-10) });
      await updateStore(store.id, { settings });
      await refreshStore();
      toast.success("Offers saved");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  const setH = (i: number, x: Partial<HappyHour>) => setHh(hh.map((h, j) => (j === i ? { ...h, ...x } : h)));
  const setP = (i: number, x: Partial<MembershipPlan>) => setPlans(plans.map((p, j) => (j === i ? { ...p, ...x } : p)));
  const label = "text-xs font-bold uppercase tracking-wide text-ink/50";

  return (
    <Card data-testid="offers-card">
      <CardHeader icon={<Clock />} title="Offers, timings & memberships" subtitle="Happy-hour prices, dishes served only at certain times, paid memberships, Google reviews and your daily sales message." />
      <div className="space-y-6">
        <section className="space-y-3">
          <p className={label}>Happy hours (automatic discount)</p>
          {hh.map((h, i) => (
            <div key={h.id} className="space-y-2 rounded-2xl bg-mist/60 p-3" data-testid="happy-row">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Name" className="min-w-36 flex-1"><Input value={h.name} placeholder="Happy hour" onChange={(e) => setH(i, { name: e.target.value })} /></Field>
                <Field label="From"><Input type="time" value={h.from} onChange={(e) => setH(i, { from: e.target.value })} /></Field>
                <Field label="To"><Input type="time" value={h.to} onChange={(e) => setH(i, { to: e.target.value })} /></Field>
                <Field label="% off"><Input className="w-20" type="number" min="1" max="90" value={h.pct || ""} onChange={(e) => setH(i, { pct: Number(e.target.value) })} data-testid="happy-pct" /></Field>
                <button type="button" onClick={() => setHh(hh.filter((_, j) => j !== i))} className="mb-1 rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove"><Trash2 className="size-4" /></button>
              </div>
              <div className="flex flex-wrap gap-1">
                {DAYS.map((d, n) => (
                  <button key={d} type="button" onClick={() => setH(i, { days: h.days.includes(n) ? h.days.filter((x) => x !== n) : [...h.days, n] })} className={cn("rounded-lg px-2 py-1 text-xs font-semibold", h.days.includes(n) ? "bg-zpurple text-white" : "bg-white text-ink/55 ring-1 ring-ink/10")}>{d}</button>
                ))}
                <span className="self-center pl-1 text-[11px] text-ink/45">{h.days.length ? "" : "Every day"}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {(cats.data ?? []).map((c) => (
                  <button key={c.id} type="button" onClick={() => setH(i, { cats: h.cats.includes(c.id) ? h.cats.filter((x) => x !== c.id) : [...h.cats, c.id] })} className={cn("rounded-lg px-2 py-1 text-xs font-semibold", h.cats.includes(c.id) ? "bg-ink text-white" : "bg-white text-ink/55 ring-1 ring-ink/10")}>{c.name}</button>
                ))}
                <span className="self-center pl-1 text-[11px] text-ink/45">{h.cats.length ? "" : "Whole menu"}</span>
              </div>
              <Toggle checked={h.active !== false} onChange={(v) => setH(i, { active: v })} label="On" />
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setHh([...hh, { id: newId(), name: "Happy hour", days: [], from: "16:00", to: "19:00", pct: 20, cats: [], active: true }])} data-testid="happy-add"><Plus className="size-4" /> Add happy hour</Button>
          <p className="text-xs text-ink/50">Prices drop by themselves at these times: on the counter, the captain app and the QR menu.</p>
        </section>

        <section className="space-y-3">
          <p className={label}>Menu timings</p>
          <p className="text-xs text-ink/50">Set a time for a category to show it only then (e.g. Breakfast 7am–11am). Leave empty = all day.</p>
          <div className="grid gap-2">
            {(cats.data ?? []).map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-mist/60 px-3 py-2">
                <span className="min-w-28 flex-1 truncate text-sm font-semibold">{c.name}</span>
                <Input type="time" className="h-9 w-28" value={hours[c.id]?.from ?? ""} onChange={(e) => setHours({ ...hours, [c.id]: { from: e.target.value, to: hours[c.id]?.to ?? "" } })} aria-label={`${c.name} from`} />
                <span className="text-xs text-ink/40">to</span>
                <Input type="time" className="h-9 w-28" value={hours[c.id]?.to ?? ""} onChange={(e) => setHours({ ...hours, [c.id]: { from: hours[c.id]?.from ?? "", to: e.target.value } })} aria-label={`${c.name} to`} />
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <p className={label}>Membership plans</p>
          {plans.map((p, i) => (
            <div key={p.id} className="flex flex-wrap items-end gap-2 rounded-2xl bg-mist/60 p-3">
              <Field label="Plan name" className="min-w-36 flex-1"><Input value={p.name} placeholder="Gold" onChange={(e) => setP(i, { name: e.target.value })} /></Field>
              <Field label="Price ₹"><Input className="w-24" type="number" min="0" value={p.price || ""} onChange={(e) => setP(i, { price: Number(e.target.value) })} /></Field>
              <Field label="Days"><Input className="w-20" type="number" min="1" value={p.days || ""} onChange={(e) => setP(i, { days: Number(e.target.value) })} /></Field>
              <Field label="% off bills"><Input className="w-20" type="number" min="0" max="50" value={p.discount || ""} onChange={(e) => setP(i, { discount: Number(e.target.value) })} /></Field>
              <button type="button" onClick={() => setPlans(plans.filter((_, j) => j !== i))} className="mb-1 rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setPlans([...plans, { id: newId(), name: "", price: 999, days: 365, discount: 10 }])} data-testid="plan-add"><Plus className="size-4" /> Add plan</Button>
          <p className="text-xs text-ink/50">Sell plans from Customers. Members get the discount on every bill by themselves.</p>
        </section>

        <section className="space-y-3">
          <p className={label}>Google reviews</p>
          <Field label="Your Google review link" hint="Google Business Profile → Ask for reviews → copy link. Customers who rate you 4–5★ are asked to post it on Google.">
            <Input value={review} placeholder="https://g.page/r/…/review" onChange={(e) => setReview(e.target.value)} data-testid="google-review" />
          </Field>
        </section>

        <section className="space-y-3">
          <p className={label}>Daily sales summary on WhatsApp</p>
          <Toggle checked={sum.on} onChange={(v) => setSum({ ...sum, on: v })} label="Send me the day's sales every night (about 11 pm)" />
          {sum.on && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your WhatsApp number" hint="Kept private"><Input type="tel" value={shownPhone} onChange={(e) => setSumPhone(e.target.value)} /></Field>
              <Field label="Template name" hint="Utility template with 5 variables: shop, date, sales, bills, payments"><Input placeholder="daily_summary" value={sum.template} onChange={(e) => setSum({ ...sum, template: e.target.value })} /></Field>
            </div>
          )}
          <p className="text-xs text-ink/50">Needs WhatsApp Business connected above. You can also send it any time from Overview → “Today’s summary”.</p>
        </section>
      </div>
      <CardFooter><Button onClick={save} loading={saving} data-testid="offers-save">Save offers</Button></CardFooter>
    </Card>
  );
}
