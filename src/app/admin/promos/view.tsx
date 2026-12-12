"use client";

import { Check, Copy, IndianRupee, Pencil, Plus, Store, Tag, Trash2, Users, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Select, Spinner, StatCard, Textarea, Toggle, toast } from "@/components/ui";
import { IS_DEMO } from "@/lib/config";
import { useAsync } from "@/lib/hooks";
import { applyPromo, commissionLabel, isValidCode, MIN_FIRST_CHARGE, normalizeCode, promoLabel, type DiscountType } from "@/lib/promo";
import { SITE } from "@/lib/site";
import { supabase } from "@/lib/supabase";
import { cn, inr, PERIODS, PLANS, isPeriod } from "@/lib/utils";

type Promo = {
  id: string;
  code: string;
  salesperson: string;
  salesperson_phone: string | null;
  discount_type: DiscountType;
  discount_value: number;
  commission_type: DiscountType;
  commission_value: number;
  max_uses: number | null;
  expires_at: string | null;
  active: boolean;
  note: string | null;
  created_at: string;
  /** Worked out when the list loads. */
  expired?: boolean;
};

type Redemption = {
  id: string;
  promo_id: string;
  code: string;
  salesperson: string;
  store_id: string | null;
  store_name: string | null;
  plan: string;
  period: string;
  full_amount: number;
  discount: number;
  paid: number;
  commission: number;
  commission_paid: boolean;
  commission_paid_at: string | null;
  created_at: string;
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
const num = (v: unknown) => Number(v) || 0;

async function load() {
  const db = supabase();
  const [p, r] = await Promise.all([
    db.from("promo_codes").select("*").order("created_at", { ascending: false }),
    db.from("promo_redemptions").select("*").order("created_at", { ascending: false }),
  ]);
  if (p.error || r.error) {
    const e = p.error ?? r.error!;
    if (e.code === "42P01" || /does not exist|schema cache/i.test(e.message)) return { missing: true as const };
    throw new Error(e.message);
  }
  return {
    missing: false as const,
    promos: (p.data ?? []).map((x) => ({
      ...x, discount_value: num(x.discount_value), commission_value: num(x.commission_value),
      expired: !!x.expires_at && new Date(x.expires_at).getTime() < Date.now(),
    })) as Promo[],
    redemptions: (r.data ?? []).map((x) => ({
      ...x, full_amount: num(x.full_amount), discount: num(x.discount), paid: num(x.paid), commission: num(x.commission),
    })) as Redemption[],
  };
}

export default function AdminPromos() {
  const { data, error, reload } = useAsync(() => (IS_DEMO ? Promise.resolve({ missing: true as const }) : load()));
  const [edit, setEdit] = useState<Promo | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (error) return <Card><p className="text-sm text-red-600">{error}</p></Card>;
  if (!data) return <Spinner />;

  if (data.missing) {
    return (
      <div>
        <PageHeader title="Promo codes" subtitle="Codes for your sales team, with discounts and commission." />
        <Card>
          <EmptyState
            icon={<Tag className="size-6" />}
            title="One database step first"
            text="Run supabase/014_promo_codes.sql in Supabase → SQL Editor, then reload this page."
          />
        </Card>
      </div>
    );
  }

  const { promos, redemptions } = data;
  const byPromo = (id: string) => redemptions.filter((r) => r.promo_id === id);
  const totals = {
    shops: redemptions.length,
    revenue: redemptions.reduce((s, r) => s + r.paid, 0),
    owed: redemptions.filter((r) => !r.commission_paid).reduce((s, r) => s + r.commission, 0),
    paidOut: redemptions.filter((r) => r.commission_paid).reduce((s, r) => s + r.commission, 0),
  };

  async function setActive(p: Promo, active: boolean) {
    const { error } = await supabase().from("promo_codes").update({ active }).eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success(active ? `${p.code} switched on` : `${p.code} switched off. It can't be used any more.`);
    reload();
  }

  async function remove(p: Promo) {
    if (!window.confirm(`Delete code ${p.code}? This can't be undone.`)) return;
    const { error } = await supabase().from("promo_codes").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success(`${p.code} deleted`);
    reload();
  }

  async function markPaid(list: Redemption[], paid: boolean) {
    if (list.length === 0) return;
    const { error } = await supabase()
      .from("promo_redemptions")
      .update({ commission_paid: paid, commission_paid_at: paid ? new Date().toISOString() : null })
      .in("id", list.map((r) => r.id));
    if (error) return toast.error(error.message);
    toast.success(paid ? `Marked ${inr(list.reduce((s, r) => s + r.commission, 0))} as paid` : "Marked as not paid");
    reload();
  }

  function copyLink(code: string) {
    const link = `${SITE.url}/signup?promo=${code}`;
    navigator.clipboard.writeText(link).then(
      () => toast.success("Link copied. Share it with the salesperson."),
      () => window.prompt("Copy this link:", link),
    );
  }

  return (
    <div>
      <PageHeader
        title="Promo codes"
        subtitle="Make a code for each salesperson. Shops get a discount on their first payment; you see who brought each shop."
        actions={<Button onClick={() => setEdit("new")} data-testid="new-promo"><Plus className="size-4" /> New code</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Shops from codes" value={String(totals.shops)} icon={<Store className="size-5" />} tone="purple" />
        <StatCard label="First payments" value={inr(totals.revenue)} icon={<IndianRupee className="size-5" />} tone="green" />
        <StatCard label="Commission to pay" value={inr(totals.owed)} icon={<Wallet className="size-5" />} tone="pink" />
        <StatCard label="Commission paid" value={inr(totals.paidOut)} icon={<Check className="size-5" />} tone="ink" />
      </div>

      <Card className="mt-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Users className="size-5 text-zpurple" /> Sales team codes</h2>
        {promos.length === 0 ? (
          <EmptyState
            icon={<Tag className="size-6" />}
            title="No promo codes yet"
            text="Create a code for each salesperson, e.g. RAHUL10 for Rahul with 10% off."
            action={<Button onClick={() => setEdit("new")}><Plus className="size-4" /> New code</Button>}
          />
        ) : (
          <div className="mt-4 space-y-3">
            {promos.map((p) => {
              const list = byPromo(p.id);
              const owed = list.filter((r) => !r.commission_paid);
              const expired = !!p.expired;
              const full = p.max_uses !== null && list.length >= p.max_uses;
              const isOpen = open === p.id;
              return (
                <div key={p.id} className={cn("rounded-2xl border p-4", p.active && !expired ? "border-ink/10" : "border-ink/5 bg-mist/60")} data-testid={`promo-${p.code}`}>
                  <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                    <div className="min-w-44 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-zpurple/10 px-2 py-0.5 font-mono text-base font-bold text-zpurple">{p.code}</span>
                        {!p.active ? <Badge tone="gray">Off</Badge> : expired ? <Badge tone="red">Expired</Badge> : full ? <Badge tone="amber">Used up</Badge> : <Badge tone="green">Active</Badge>}
                      </div>
                      <p className="mt-1.5 font-semibold">{p.salesperson}</p>
                      {p.salesperson_phone && <p className="text-xs text-ink/50">{p.salesperson_phone}</p>}
                    </div>
                    <div className="text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink/40">Shop gets</p>
                      <p className="font-semibold">{promoLabel(p.discount_type, p.discount_value)}</p>
                      <p className="text-xs text-ink/50">first payment</p>
                    </div>
                    <div className="text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink/40">Commission</p>
                      <p className="font-semibold">{commissionLabel(p.commission_type, p.commission_value)}</p>
                      <p className="text-xs text-ink/50">{p.expires_at ? `Ends ${fmt(p.expires_at)}` : "No end date"}</p>
                    </div>
                    <div className="text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink/40">Shops</p>
                      <p className="font-semibold">{list.length}{p.max_uses ? <span className="text-ink/45"> / {p.max_uses}</span> : null}</p>
                      <p className="text-xs text-ink/50">{inr(list.reduce((s, r) => s + r.paid, 0))} paid</p>
                    </div>
                    <div className="text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink/40">To pay</p>
                      <p className={cn("font-semibold", owed.length ? "text-zpink" : "text-ink/45")}>{inr(owed.reduce((s, r) => s + r.commission, 0))}</p>
                      {owed.length > 0 && (
                        <button onClick={() => markPaid(owed, true)} className="text-xs font-semibold text-zpurple hover:underline">Mark all paid</button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3">
                    <Toggle checked={p.active} onChange={(v) => setActive(p, v)} label={p.active ? "On" : "Off"} />
                    <span className="flex-1" />
                    <Button size="sm" variant="ghost" onClick={() => copyLink(p.code)} title="Copy signup link with this code"><Copy className="size-3.5" /> Share link</Button>
                    <Button size="sm" variant="outline" onClick={() => setOpen(isOpen ? null : p.id)} disabled={list.length === 0}>
                      <Store className="size-3.5" /> {isOpen ? "Hide shops" : `Shops (${list.length})`}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEdit(p)} title="Edit"><Pencil className="size-3.5" /></Button>
                    {list.length === 0 && (
                      <Button size="sm" variant="ghost" onClick={() => remove(p)} title="Delete" className="hover:text-red-600"><Trash2 className="size-3.5" /></Button>
                    )}
                  </div>

                  {isOpen && list.length > 0 && (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[640px] text-sm">
                        <thead>
                          <tr className="text-left text-xs uppercase tracking-wide text-ink/45">
                            <th className="pb-2">Shop</th><th className="pb-2">Plan</th><th className="pb-2">Date</th>
                            <th className="pb-2 text-right">Paid</th><th className="pb-2 text-right">Discount</th><th className="pb-2 text-right">Commission</th><th className="pb-2 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-ink/5">
                          {list.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2 font-semibold">{r.store_name ?? "Deleted store"}</td>
                              <td className="py-2 text-ink/60">
                                {PLANS[r.plan as keyof typeof PLANS]?.name ?? r.plan} · {isPeriod(r.period) ? PERIODS[r.period].label.toLowerCase() : r.period}
                              </td>
                              <td className="py-2 text-ink/60">{fmt(r.created_at)}</td>
                              <td className="py-2 text-right">{inr(r.paid)}</td>
                              <td className="py-2 text-right text-ink/50">{inr(r.discount)}</td>
                              <td className="py-2 text-right font-semibold">{inr(r.commission)}</td>
                              <td className="py-2 text-right">
                                <button
                                  onClick={() => markPaid([r], !r.commission_paid)}
                                  className={cn("rounded-full px-2.5 py-1 text-xs font-bold", r.commission_paid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}
                                  title={r.commission_paid ? "Click to mark as not paid" : "Click when you've paid this commission"}
                                >
                                  {r.commission_paid ? `Paid${r.commission_paid_at ? ` ${fmt(r.commission_paid_at)}` : ""}` : "Not paid"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <p className="mt-4 text-xs text-ink/45">
        A shop can use one code, on its first paid plan only. The discount is on the first payment (first month, 6 months or year); renewals are full price.
        The first payment never goes below ₹{MIN_FIRST_CHARGE}. Commission is worked out on what the shop actually paid. You pay the salesperson yourself, then mark it paid here.
      </p>

      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "New promo code" : edit ? `Edit ${edit.code}` : ""}>
        {edit !== null && (
          <PromoForm
            promo={edit === "new" ? null : edit}
            taken={promos.map((p) => p.code)}
            onDone={() => {
              setEdit(null);
              reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function PromoForm({ promo, taken, onDone }: { promo: Promo | null; taken: string[]; onDone: () => void }) {
  const [salesperson, setSalesperson] = useState(promo?.salesperson ?? "");
  const [phone, setPhone] = useState(promo?.salesperson_phone ?? "");
  const [code, setCode] = useState(promo?.code ?? "");
  const [codeTouched, setCodeTouched] = useState(!!promo);
  const [dType, setDType] = useState<DiscountType>(promo?.discount_type ?? "percent");
  const [dValue, setDValue] = useState(promo ? String(promo.discount_value) : "10");
  const [cType, setCType] = useState<DiscountType>(promo?.commission_type ?? "percent");
  const [cValue, setCValue] = useState(promo ? String(promo.commission_value) : "20");
  const [maxUses, setMaxUses] = useState(promo?.max_uses ? String(promo.max_uses) : "");
  const [ends, setEnds] = useState(promo?.expires_at ? promo.expires_at.slice(0, 10) : "");
  const [note, setNote] = useState(promo?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Suggest a code from the name + discount (e.g. "Rahul Sharma", 10% → RAHUL10) until the admin types one.
  const suggested = normalizeCode(salesperson.split(/\s+/)[0] ?? "").slice(0, 14) + (Number(dValue) > 0 ? String(Math.round(Number(dValue))) : "");
  const finalCode = codeTouched ? code : suggested;
  const sample = PLANS.starter.price;
  const d = Number(dValue);

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    const c = normalizeCode(finalCode);
    if (!salesperson.trim()) return setErr("Add the salesperson’s name.");
    if (!isValidCode(c)) return setErr("Code must be 3–20 letters or numbers, e.g. RAHUL10.");
    if (!promo && taken.includes(c)) return setErr(`${c} is already used. Pick another code.`);
    if (!(d > 0)) return setErr("Enter the discount.");
    if (dType === "percent" && d > 95) return setErr("Discount can be at most 95%.");
    const cv = Number(cValue || 0);
    if (cv < 0 || (cType === "percent" && cv > 100)) return setErr("Check the commission.");
    const row = {
      salesperson: salesperson.trim(),
      salesperson_phone: phone.trim() || null,
      discount_type: dType,
      discount_value: d,
      commission_type: cType,
      commission_value: cv,
      max_uses: maxUses ? Math.max(1, Math.round(Number(maxUses))) : null,
      expires_at: ends ? new Date(`${ends}T23:59:59+05:30`).toISOString() : null,
      note: note.trim() || null,
    };
    setBusy(true);
    try {
      const db = supabase().from("promo_codes");
      const { error } = promo ? await db.update(row).eq("id", promo.id) : await db.insert({ ...row, code: c });
      if (error) throw new Error(error.code === "23505" ? `${c} is already used. Pick another code.` : error.message);
      toast.success(promo ? `${promo.code} saved` : `Code ${c} created for ${row.salesperson}`);
      onDone();
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4" data-testid="promo-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Salesperson name *">
          <Input value={salesperson} onChange={(e) => setSalesperson(e.target.value)} maxLength={100} placeholder="e.g. Rahul Sharma" autoFocus />
        </Field>
        <Field label="Salesperson phone">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} type="tel" placeholder="+91 98765 43210" />
        </Field>
      </div>

      <Field label="Promo code *" hint={promo ? "The code can’t be changed once made." : "Shop owners type this when they buy a plan."}>
        <Input
          value={finalCode}
          disabled={!!promo}
          onChange={(e) => {
            setCodeTouched(true);
            setCode(normalizeCode(e.target.value));
          }}
          placeholder="RAHUL10"
          className="font-mono uppercase"
        />
      </Field>

      <div className="rounded-2xl bg-mist p-4">
        <p className="text-sm font-bold">Discount for the shop <span className="font-normal text-ink/50">(first payment only)</span></p>
        <div className="mt-2 flex gap-2">
          <Select className="w-40" value={dType} onChange={(e) => setDType(e.target.value as DiscountType)}>
            <option value="percent">% off</option>
            <option value="flat">₹ off</option>
          </Select>
          <Input type="number" min={1} max={dType === "percent" ? 95 : undefined} step="1" value={dValue} onChange={(e) => setDValue(e.target.value)} />
        </div>
        {d > 0 && (
          <p className="mt-2 text-xs text-ink/55">
            Example: Starter monthly {inr(sample)} → first payment{" "}
            <b className="text-emerald-700">{inr(applyPromo(sample, dType, d))}</b>, then {inr(sample)}/month.
          </p>
        )}
      </div>

      <div className="rounded-2xl bg-mist p-4">
        <p className="text-sm font-bold">Commission for {salesperson.trim().split(/\s+/)[0] || "the salesperson"}</p>
        <div className="mt-2 flex gap-2">
          <Select className="w-40" value={cType} onChange={(e) => setCType(e.target.value as DiscountType)}>
            <option value="percent">% of payment</option>
            <option value="flat">₹ per shop</option>
          </Select>
          <Input type="number" min={0} step="1" value={cValue} onChange={(e) => setCValue(e.target.value)} />
        </div>
        <p className="mt-2 text-xs text-ink/55">Worked out on each shop’s first payment (what they actually paid).</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Max shops (optional)" hint="Leave empty for no limit.">
          <Input type="number" min={1} step="1" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="No limit" />
        </Field>
        <Field label="Last day (optional)" hint="Leave empty to never end.">
          <Input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </Field>
      </div>

      <Field label="Note (only you see this)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="e.g. Ludhiana area, joined Dec 2026" />
      </Field>

      {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={busy}>{promo ? "Save" : "Create code"}</Button>
      </div>
    </form>
  );
}
