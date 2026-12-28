"use client";

import { BadgePercent, Cake, Download, IdCard, MessageCircle, Megaphone, Plus, Search, Send, Star, Ticket, Trash2, Upload, UserRound, Wallet } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { downloadCsv } from "@/components/portal/DateRange";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Select, Spinner, StatCard, Textarea, Toggle, toast } from "@/components/ui";
import { settingsOf } from "@/lib/gst";
import { useAsync } from "@/lib/hooks";
import { deleteCoupon, deleteCustomer, deleteFeedback, importCustomers, issueGiftCard, listCoupons, listCustomers, listFeedback, listGiftCards, saveCoupon, saveCustomer, sellMembership, sendCampaign, setGiftCardActive, walletTopup } from "@/lib/pos";
import { memberPlan } from "@/lib/pricing";
import type { Coupon, Customer, GiftCard } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

type Tab = "customers" | "coupons" | "gift" | "feedback" | "broadcast";
type Segment = "all" | "due" | "birthday" | "away" | "top" | "members";
type SellMode = "cash" | "upi" | "card";

const SEGMENTS: { id: Segment; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "top", label: "Top spenders" },
  { id: "away", label: "Not seen in 30 days" },
  { id: "birthday", label: "Birthday this month" },
  { id: "due", label: "Owe money" },
  { id: "members", label: "Members" },
];

function inSegment(c: Customer, s: Segment, top: number) {
  if (s === "due") return c.due > 0;
  if (s === "birthday") return !!c.birthday && new Date(c.birthday).getMonth() === new Date().getMonth();
  if (s === "away") return !c.last_visit || Date.now() - new Date(c.last_visit).getTime() > 30 * 86_400_000;
  if (s === "top") return c.spent >= top;
  if (s === "members") return !!c.member_until && new Date(c.member_until).getTime() > Date.now();
  return true;
}
const wa = (phone: string, text: string) => `https://wa.me/91${phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(text)}`;

/** Simple CSV parser (quoted cells, commas, new lines). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export default function CustomersPage() {
  const { store } = useStore();
  const [tab, setTab] = useState<Tab>("customers");
  const data = useAsync(async () => {
    const [customers, coupons, feedback] = await Promise.all([listCustomers(store.id), listCoupons(store.id), listFeedback(store.id)]);
    return { customers, coupons, feedback };
  }, [store.id]);

  if (data.loading && !data.data) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (data.error) return <EmptyState icon={<UserRound className="size-6" />} title="Customers aren't ready" text={data.error} />;
  const customers = data.data?.customers ?? [];
  const fb = data.data?.feedback ?? [];
  const avg = fb.length ? Math.round((fb.reduce((a, f) => a + f.rating, 0) / fb.length) * 10) / 10 : 0;

  return (
    <div>
      <PageHeader title="Customers & offers" subtitle="Everyone who gives their mobile number at billing is saved here with visits, spend, points and money owed." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <StatCard label="Customers" value={String(customers.length)} icon={<UserRound className="size-5" />} />
        <StatCard label="Repeat customers" value={String(customers.filter((c) => c.visits > 1).length)} icon={<Star className="size-5" />} tone="purple" />
        <StatCard label="Money owed" value={inr(customers.reduce((a, c) => a + c.due, 0))} icon={<Ticket className="size-5" />} tone="ink" />
        <StatCard label="Rating" value={avg ? `${avg} ★` : "—"} icon={<Star className="size-5" />} tone="green" trend={`${fb.length} reviews`} />
      </div>
      <div className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto">
        {([["customers", "Customers", UserRound], ["coupons", "Coupons", Ticket], ["gift", "Gift cards", IdCard], ["feedback", "Feedback", Star], ["broadcast", "WhatsApp offers", Megaphone]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cn("flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold", tab === id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>
      {tab === "customers" && <CustomerList storeId={store.id} rows={customers} onChange={data.reload} />}
      {tab === "coupons" && <Coupons storeId={store.id} rows={data.data?.coupons ?? []} onChange={data.reload} />}
      {tab === "gift" && <GiftCards storeId={store.id} />}
      {tab === "feedback" && (
        fb.length === 0 ? <EmptyState icon={<Star className="size-6" />} title="No feedback yet" text="Turn on 'Ask for feedback' in Settings → Features. Customers rate you after their order." /> : (
          <div className="grid gap-2 sm:grid-cols-2">
            {fb.map((f) => (
              <Card key={f.id} className="p-3">
                <div className="flex items-start justify-between">
                  <p className="text-amber-500">{"★".repeat(f.rating)}<span className="text-ink/15">{"★".repeat(5 - f.rating)}</span></p>
                  <button className="p-1 text-ink/25 hover:text-red-500" aria-label="Delete feedback" onClick={async () => { if (confirm("Delete this feedback?")) { await deleteFeedback(f.id).catch((e) => toast.error(errMsg(e))); data.reload(); } }}><Trash2 className="size-3.5" /></button>
                </div>
                {f.comment && <p className="mt-1 text-sm">{f.comment}</p>}
                <p className="mt-1 text-xs text-ink/45">{[f.name, f.phone, f.order_number ? `order #${f.order_number}` : "", new Date(f.created_at).toLocaleDateString("en-IN")].filter(Boolean).join(" · ")}</p>
              </Card>
            ))}
          </div>
        )
      )}
      {tab === "broadcast" && <Broadcast storeId={store.id} storeName={store.name} rows={customers} connected={settingsOf(store).waAuto !== undefined} />}
    </div>
  );
}

function CustomerList({ storeId, rows, onChange }: { storeId: string; rows: Customer[]; onChange: () => void }) {
  const { store } = useStore();
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<Segment>("all");
  const [edit, setEdit] = useState<Partial<Customer> | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const top = useMemo(() => { const s = rows.map((c) => c.spent).sort((a, b) => b - a); return s[Math.max(0, Math.floor(s.length * 0.2) - 1)] ?? 0; }, [rows]);
  const list = rows.filter((c) => inSegment(c, seg, top) && (!q.trim() || c.phone.includes(q.trim()) || c.name.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => b.spent - a.spent);
  const pts = settingsOf(store).loyalty;
  const anyWallet = rows.some((c) => (c.wallet ?? 0) > 0);

  async function onImport(f: File) {
    const rowsIn = parseCsv(await f.text());
    if (!rowsIn.length) return toast.error("Empty file");
    const head = rowsIn[0].map((h) => h.trim().toLowerCase());
    const col = (names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
    const hasHead = col(["phone", "mobile", "number"]) >= 0;
    const pi = hasHead ? col(["phone", "mobile", "number"]) : 0, ni = hasHead ? col(["name"]) : 1, ei = hasHead ? col(["email"]) : 2, bi = hasHead ? col(["birth", "dob"]) : 3;
    const body = hasHead ? rowsIn.slice(1) : rowsIn;
    try {
      const n = await importCustomers(storeId, body.map((r) => ({ phone: r[pi] ?? "", name: ni >= 0 ? r[ni]?.trim() : "", email: ei >= 0 ? r[ei]?.trim() : "", birthday: bi >= 0 && r[bi] && !isNaN(Date.parse(r[bi])) ? new Date(r[bi]).toISOString().slice(0, 10) : null })));
      toast.success(`${n} customers imported`);
      onChange();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {SEGMENTS.map((s) => <button key={s.id} onClick={() => setSeg(s.id)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", seg === s.id ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}>{s.label}</button>)}
        </div>
        <div className="flex gap-2">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" /><Input className="h-9 w-48 pl-9" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <input ref={file} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
          <Button size="sm" variant="secondary" onClick={() => file.current?.click()} title="CSV with phone, name, email, birthday"><Upload className="size-4" /> Import</Button>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv("customers", [["Phone", "Name", "Email", "Birthday", "GSTIN", "Visits", "Spent", "Points", "Owes", "Last visit"], ...list.map((c) => [c.phone, c.name, c.email, c.birthday ?? "", c.gstin, c.visits, c.spent, c.points, c.due, c.last_visit ? new Date(c.last_visit).toLocaleDateString("en-IN") : ""])])}><Download className="size-4" /> Export</Button>
          <Button size="sm" onClick={() => setEdit({})}><Plus className="size-4" /> Add</Button>
        </div>
      </div>
      {list.length === 0 ? <EmptyState icon={<UserRound className="size-6" />} title="No customers here" text="Add the customer's mobile number when you bill, or import a list." /> : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="customer-table">
              <thead className="bg-mist/60 text-left text-xs text-ink/50"><tr><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Visits</th><th className="px-3 py-2 text-right">Spent</th>{pts?.enabled && <th className="px-3 py-2 text-right">Points</th>}<th className="px-3 py-2 text-right">Owes</th>{anyWallet && <th className="px-3 py-2 text-right">Wallet</th>}<th className="px-3 py-2" /></tr></thead>
              <tbody>
                {list.slice(0, 500).map((c) => (
                  <tr key={c.id} className="border-t border-ink/5">
                    <td className="px-3 py-2"><button className="text-left" onClick={() => setEdit(c)}><b>{c.name || "—"}</b> <span className="text-ink/50">{c.phone}</span>{c.birthday && new Date(c.birthday).getMonth() === new Date().getMonth() && <Cake className="ml-1 inline size-3.5 text-zpink" />}{memberPlan(settingsOf(store), c) && <Badge tone="purple" className="ml-1">{memberPlan(settingsOf(store), c)!.name}</Badge>}</button></td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.visits}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{inr(c.spent)}</td>
                    {pts?.enabled && <td className="px-3 py-2 text-right tabular-nums">{c.points}</td>}
                    <td className="px-3 py-2 text-right tabular-nums">{c.due > 0 ? <Badge tone="amber">{inr(c.due)}</Badge> : "—"}</td>
                    {anyWallet && <td className="px-3 py-2 text-right tabular-nums">{c.wallet ? inr(c.wallet) : "—"}</td>}
                    <td className="px-3 py-2 text-right"><a href={wa(c.phone, c.due > 0 ? `Hi ${c.name || ""}, a gentle reminder from ${store.name}: ₹${c.due} is pending on your account. Thank you!` : `Hi ${c.name || ""}! `)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><MessageCircle className="size-3.5" /> {c.due > 0 ? "Remind" : "Chat"}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Customer" : "Add customer"}>
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Mobile"><Input type="tel" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} disabled={!!edit.id} data-testid="c-phone" /></Field>
              <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="c-name" /></Field>
              <Field label="Email"><Input type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="Birthday"><Input type="date" value={edit.birthday ?? ""} onChange={(e) => setEdit({ ...edit, birthday: e.target.value || null })} /></Field>
            </div>
            <Field label="GSTIN (business customer)"><Input className="uppercase" value={edit.gstin ?? ""} onChange={(e) => setEdit({ ...edit, gstin: e.target.value.toUpperCase() })} /></Field>
            {edit.gstin && (
              <div className="grid grid-cols-[1fr_100px] gap-2">
                <Field label="Address (for e-invoice)"><Input value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
                <Field label="PIN"><Input inputMode="numeric" maxLength={6} value={edit.pin ?? ""} onChange={(e) => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, "") })} /></Field>
              </div>
            )}
            <Field label="Notes"><Input placeholder="Likes less spicy, regular on Sundays…" value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
            {edit.id && <p className="text-xs text-ink/50">{edit.visits} visits · spent {inr(edit.spent ?? 0)} · {edit.points} points{edit.due ? ` · owes ${inr(edit.due)}` : ""}</p>}
            {edit.id && <Prepaid customer={edit as Customer} onDone={(c) => { setEdit({ ...edit, ...c }); onChange(); }} />}
            <div className="flex gap-2">
              <Button className="flex-1" data-testid="c-save" onClick={async () => {
                const phone = (edit.phone ?? "").replace(/\D/g, "").slice(-10);
                if (phone.length !== 10) return toast.error("Enter a 10-digit mobile number");
                try { await saveCustomer({ visits: 0, spent: 0, points: 0, due: 0, email: "", gstin: "", notes: "", name: "", birthday: null, ...edit, phone, store_id: storeId }); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); }
              }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Delete this customer? Their bills stay.")) return; try { await deleteCustomer(edit.id!); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function Coupons({ storeId, rows, onChange }: { storeId: string; rows: Coupon[]; onChange: () => void }) {
  const [edit, setEdit] = useState<Partial<Coupon> | null>(null);
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-ink/55">Codes the cashier types at billing (or customers share). Usage is counted automatically.</p>
        <Button size="sm" onClick={() => setEdit({ kind: "percent", value: 10, active: true, min_bill: 0, max_discount: 0, max_uses: 0 })} data-testid="add-coupon"><Plus className="size-4" /> New coupon</Button>
      </div>
      {rows.length === 0 ? <EmptyState icon={<Ticket className="size-6" />} title="No coupons" text="Create one like WELCOME10 for 10% off." /> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c) => (
            <button key={c.id} onClick={() => setEdit(c)} className="rounded-2xl bg-white p-3 text-left ring-1 ring-ink/10 hover:ring-zpurple">
              <div className="flex items-center justify-between"><b className="font-mono text-lg">{c.code}</b>{c.active ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</div>
              <p className="text-sm">{c.kind === "percent" ? `${c.value}% off` : `${inr(c.value)} off`}{c.min_bill ? ` on ${inr(c.min_bill)}+` : ""}{c.kind === "percent" && c.max_discount ? ` (max ${inr(c.max_discount)})` : ""}</p>
              <p className="text-xs text-ink/45">Used {c.used}{c.max_uses ? ` / ${c.max_uses}` : ""} times{c.expires_at ? ` · till ${new Date(c.expires_at).toLocaleDateString("en-IN")}` : ""}</p>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit coupon" : "New coupon"}>
        {edit && (
          <div className="space-y-3">
            <Field label="Code"><Input className="font-mono uppercase" value={edit.code ?? ""} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase().replace(/\s/g, "") })} autoFocus data-testid="cp-code" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Type"><select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Coupon["kind"] })}><option value="percent">% off</option><option value="flat">₹ off</option></select></Field>
              <Field label={edit.kind === "percent" ? "Percent" : "Rupees"}><Input type="number" inputMode="decimal" value={edit.value ?? ""} onChange={(e) => setEdit({ ...edit, value: e.target.value as unknown as number })} data-testid="cp-value" /></Field>
              <Field label="Minimum bill (₹)"><Input type="number" value={edit.min_bill ?? ""} onChange={(e) => setEdit({ ...edit, min_bill: e.target.value as unknown as number })} /></Field>
              {edit.kind === "percent" && <Field label="Max discount (₹, 0 = no limit)"><Input type="number" value={edit.max_discount ?? ""} onChange={(e) => setEdit({ ...edit, max_discount: e.target.value as unknown as number })} /></Field>}
              <Field label="Uses allowed (0 = unlimited)"><Input type="number" value={edit.max_uses ?? ""} onChange={(e) => setEdit({ ...edit, max_uses: e.target.value as unknown as number })} /></Field>
              <Field label="Valid till"><Input type="date" value={edit.expires_at?.slice(0, 10) ?? ""} onChange={(e) => setEdit({ ...edit, expires_at: e.target.value ? new Date(e.target.value + "T23:59:59").toISOString() : null })} /></Field>
            </div>
            <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Coupon is on" />
            <div className="flex gap-2">
              <Button className="flex-1" data-testid="cp-save" onClick={async () => {
                if (!edit.code || edit.code.length < 3) return toast.error("Code needs at least 3 letters");
                const value = Number(edit.value) || 0;
                if (!(value > 0) || (edit.kind === "percent" && value > 100)) return toast.error("Check the discount value");
                try { await saveCoupon({ used: 0, expires_at: null, ...edit, value, min_bill: Number(edit.min_bill) || 0, max_discount: Number(edit.max_discount) || 0, max_uses: Math.floor(Number(edit.max_uses) || 0), active: edit.active !== false, store_id: storeId } as Partial<Coupon> & { store_id: string }); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); }
              }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Delete this coupon?")) return; try { await deleteCoupon(edit.id!); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function Broadcast({ storeId, storeName, rows, connected }: { storeId: string; storeName: string; rows: Customer[]; connected: boolean }) {
  const [tpl, setTpl] = useState({ name: "", lang: "en", withName: true });
  const [progress, setProgress] = useState<{ done: number; sent: number; failed: number } | null>(null);
  const [seg, setSeg] = useState<Segment>("away");
  const [text, setText] = useState(`Hi {name}! We miss you at ${storeName}. Show this message for 10% off on your next visit. 🙂`);
  const [sent, setSent] = useState<string[]>([]);
  const top = useMemo(() => { const s = rows.map((c) => c.spent).sort((a, b) => b - a); return s[Math.max(0, Math.floor(s.length * 0.2) - 1)] ?? 0; }, [rows]);
  const list = rows.filter((c) => inSegment(c, seg, top));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card className="space-y-3 p-4">
        <Field label="Who"><div className="flex flex-wrap gap-1.5">{SEGMENTS.map((s) => <button key={s.id} onClick={() => { setSeg(s.id); setSent([]); }} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", seg === s.id ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}>{s.label}</button>)}</div></Field>
        <Field label="Message" hint="{name} becomes the customer's name"><Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <p className="text-xs text-ink/50">Tap each customer to open WhatsApp with the message ready, then press send.</p>
        <div className="space-y-2 border-t border-ink/5 pt-3" data-testid="campaign">
          <p className="flex items-center gap-1.5 text-sm font-bold"><Send className="size-4 text-emerald-600" /> Send to all at once (WhatsApp Business)</p>
          {!connected ? (
            <p className="text-xs text-ink/50">Connect WhatsApp Business in Settings first. Bulk offers need a Meta-approved <b>Marketing</b> template; Meta charges per message.</p>
          ) : (
            <>
              <div className="grid grid-cols-[1fr_80px] gap-2">
                <Field label="Approved template name"><Input placeholder="weekend_offer" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} /></Field>
                <Field label="Language"><Input value={tpl.lang} onChange={(e) => setTpl({ ...tpl, lang: e.target.value })} /></Field>
              </div>
              <Toggle checked={tpl.withName} onChange={(v) => setTpl({ ...tpl, withName: v })} label="Template has {{1}} = customer name" />
              <Button size="sm" disabled={!tpl.name.trim() || !list.length || (progress !== null && progress.done < list.length)} onClick={async () => {
                if (!confirm(`Send "${tpl.name}" to ${list.length} customers? Meta charges for each message.`)) return;
                const p = { done: 0, sent: 0, failed: 0 };
                setProgress({ ...p });
                for (let i = 0; i < list.length; i += 25) {
                  const chunk = list.slice(i, i + 25);
                  try {
                    const r = await sendCampaign(storeId, { template: tpl.name.trim(), lang: tpl.lang.trim() || "en", withName: tpl.withName, to: chunk.map((c) => ({ phone: c.phone, name: c.name })) });
                    p.sent += r.sent; p.failed += r.failed.length;
                    if (r.failed[0]) toast.error(r.failed[0].error);
                  } catch (e) {
                    toast.error(errMsg(e));
                    p.failed += chunk.length;
                    p.done = list.length;
                    setProgress({ ...p });
                    return;
                  }
                  p.done += chunk.length;
                  setProgress({ ...p });
                }
                toast.success(`${p.sent} messages sent`);
              }} data-testid="campaign-send"><Send className="size-4" /> Send to {list.length}</Button>
              {progress && <p className="text-xs text-ink/55">{progress.done}/{list.length} · {progress.sent} sent{progress.failed ? ` · ${progress.failed} failed` : ""}</p>}
            </>
          )}
        </div>
      </Card>
      <Card className="max-h-[60vh] overflow-y-auto p-2">
        <p className="px-2 py-1 text-xs font-semibold text-ink/50">{list.length} customers · {sent.length} opened</p>
        {list.map((c) => (
          <a key={c.id} href={wa(c.phone, text.replaceAll("{name}", c.name || "there"))} target="_blank" rel="noreferrer" onClick={() => setSent((s) => [...new Set([...s, c.id])])} className={cn("flex items-center justify-between rounded-xl px-3 py-2 text-sm hover:bg-mist", sent.includes(c.id) && "opacity-50")}>
            <span><b>{c.name || "—"}</b> <span className="text-ink/50">{c.phone}</span></span>
            <MessageCircle className={cn("size-4", sent.includes(c.id) ? "text-ink/30" : "text-emerald-600")} />
          </a>
        ))}
      </Card>
    </div>
  );
}

/** Wallet top-up and membership for one customer. */
function Prepaid({ customer, onDone }: { customer: Customer; onDone: (c: Partial<Customer>) => void }) {
  const { store, access } = useStore();
  const plans = settingsOf(store).memberships ?? [];
  const plan = memberPlan(settingsOf(store), customer);
  const [amt, setAmt] = useState("");
  const [mode, setMode] = useState<SellMode>("cash");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [busy, setBusy] = useState("");
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); } };
  const modes = <Select className="h-10 w-24" value={mode} onChange={(e) => setMode(e.target.value as SellMode)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></Select>;
  return (
    <div className="space-y-3 rounded-2xl bg-mist/60 p-3" data-testid="prepaid">
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50"><Wallet className="size-3.5" /> Wallet · {inr(customer.wallet ?? 0)}</p>
        <div className="flex gap-2">
          <Input className="h-10 flex-1" type="number" inputMode="decimal" placeholder={access.role === "owner" ? "₹ to add (minus = refund)" : "₹ to add"} value={amt} onChange={(e) => setAmt(e.target.value)} data-testid="wallet-amt" />
          {modes}
          <Button size="sm" loading={busy === "w"} onClick={() => run("w", async () => { const n = Number(amt); const bal = await walletTopup(store.id, customer.phone, customer.name, n, mode); toast.success(`Wallet: ${inr(bal)}`); setAmt(""); onDone({ wallet: bal }); })} data-testid="wallet-add">Add</Button>
        </div>
      </div>
      {plans.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50"><BadgePercent className="size-3.5" /> Membership{plan ? ` · ${plan.name} till ${new Date(customer.member_until!).toLocaleDateString("en-IN")}` : ""}</p>
          <div className="flex gap-2">
            <Select className="h-10 flex-1" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {inr(p.price)} · {p.days} days · {p.discount}% off</option>)}
            </Select>
            {modes}
            <Button size="sm" loading={busy === "m"} onClick={() => run("m", async () => { const until = await sellMembership(store.id, customer.phone, customer.name, planId, mode); toast.success(`Member till ${new Date(until).toLocaleDateString("en-IN")}`); onDone({ member_plan: planId, member_until: until }); })} data-testid="member-sell">{plan?.id === planId ? "Renew" : "Sell"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function GiftCards({ storeId }: { storeId: string }) {
  const { store } = useStore();
  const cards = useAsync(() => listGiftCards(storeId), [storeId]);
  const [sell, setSell] = useState<{ amount: string; mode: SellMode; name: string; phone: string; days: string } | null>(null);
  const [made, setMade] = useState("");
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const rows = cards.data ?? [];
  const live = rows.filter((g) => g.active && g.balance > 0 && (!g.expires_at || new Date(g.expires_at).getTime() > now));
  async function issue() {
    if (!sell) return;
    setBusy(true);
    try {
      const code = await issueGiftCard(storeId, { amount: Number(sell.amount), mode: sell.mode, name: sell.name.trim(), phone: sell.phone, days: Number(sell.days) || 0 });
      setMade(code);
      cards.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const shareText = (g: Pick<GiftCard, "code" | "balance">) => `Your ${store.name} gift card: ${g.code} worth ${inr(g.balance)}. Show this code when you pay.`;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink/55">Sell gift cards; customers pay with the code at billing (Checkout → Gift card). Unused balance stays on the card. {live.length} active · {inr(live.reduce((a, g) => a + g.balance, 0))} not used yet.</p>
        <Button size="sm" onClick={() => { setMade(""); setSell({ amount: "500", mode: "cash", name: "", phone: "", days: "365" }); }} data-testid="gift-sell"><Plus className="size-4" /> Sell gift card</Button>
      </div>
      {cards.loading && !cards.data ? <Spinner /> : rows.length === 0 ? <EmptyState icon={<IdCard className="size-6" />} title="No gift cards yet" text="Sell one for birthdays, festivals or corporate gifts." /> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((g) => (
            <div key={g.id} className="rounded-2xl bg-white p-3 ring-1 ring-ink/10">
              <div className="flex items-center justify-between"><b className="font-mono text-lg">{g.code}</b>{g.active ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</div>
              <p className="text-sm"><b>{inr(g.balance)}</b> <span className="text-ink/45">of {inr(g.initial)}</span></p>
              <p className="text-xs text-ink/45">{[g.name, g.phone, g.expires_at ? `till ${new Date(g.expires_at).toLocaleDateString("en-IN")}` : "no expiry"].filter(Boolean).join(" · ")}</p>
              <div className="mt-2 flex gap-3 text-xs font-semibold">
                {g.phone && <a className="text-emerald-700" href={wa(g.phone, shareText(g))} target="_blank" rel="noreferrer"><MessageCircle className="inline size-3.5" /> Send</a>}
                <button className="text-ink/50" onClick={async () => { await setGiftCardActive(storeId, g.id, !g.active).catch((e) => toast.error(errMsg(e))); cards.reload(); }}>{g.active ? "Turn off" : "Turn on"}</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!sell} onClose={() => setSell(null)} title={made ? "Gift card ready" : "Sell a gift card"}>
        {sell && (made ? (
          <div className="space-y-3 text-center">
            <p className="font-mono text-3xl font-bold tracking-wider" data-testid="gift-made">{made}</p>
            <p className="text-sm text-ink/55">Worth {inr(Number(sell.amount))}. Give this code to the customer.</p>
            {sell.phone.replace(/\D/g, "").length >= 10 && <a className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700" href={wa(sell.phone, shareText({ code: made, balance: Number(sell.amount) }))} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> Send on WhatsApp</a>}
            <Button className="w-full" onClick={() => setSell(null)}>Done</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount ₹"><Input type="number" value={sell.amount} onChange={(e) => setSell({ ...sell, amount: e.target.value })} data-testid="gift-amount" /></Field>
              <Field label="Paid by"><Select value={sell.mode} onChange={(e) => setSell({ ...sell, mode: e.target.value as SellMode })}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></Select></Field>
              <Field label="For (name)"><Input value={sell.name} onChange={(e) => setSell({ ...sell, name: e.target.value })} /></Field>
              <Field label="Mobile (optional)"><Input type="tel" value={sell.phone} onChange={(e) => setSell({ ...sell, phone: e.target.value })} /></Field>
              <Field label="Valid for days (0 = no expiry)"><Input type="number" value={sell.days} onChange={(e) => setSell({ ...sell, days: e.target.value })} /></Field>
            </div>
            <Button className="w-full" loading={busy} onClick={issue} data-testid="gift-issue">Make gift card</Button>
          </div>
        ))}
      </Modal>
    </>
  );
}
