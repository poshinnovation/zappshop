"use client";

import { AlertTriangle, Boxes, CalendarClock, History, Package, Plus, ShoppingCart, Trash2, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { downloadCsv } from "@/components/portal/DateRange";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Spinner, StatCard, toast } from "@/components/ui";
import { listItems } from "@/lib/api";
import { useAsync, useLive } from "@/lib/hooks";
import { adjustStock, deleteIngredient, deletePurchase, deleteVendor, listIngredients, listPurchases, listStockMoves, listVendors, saveIngredient, savePurchase, saveVendor } from "@/lib/pos";
import type { Ingredient, Item, PurchaseLine, Vendor } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

type Tab = "stock" | "ingredients" | "purchases" | "vendors" | "log";
const UNITS = ["kg", "g", "l", "ml", "pcs", "pack", "dozen", "box"];

const low = (stock: number, lowAt: number) => stock <= 0 ? "out" : lowAt > 0 && stock <= lowAt ? "low" : "";
const daysTo = (d?: string | null) => (d ? Math.ceil((new Date(d + "T23:59").getTime() - Date.now()) / 86_400_000) : null);

export default function InventoryPage() {
  const { store } = useStore();
  const [tab, setTab] = useState<Tab>("stock");
  const data = useAsync(async () => {
    const [items, ingredients, vendors, purchases, moves] = await Promise.all([listItems(store.id), listIngredients(store.id), listVendors(store.id), listPurchases(store.id), listStockMoves(store.id)]);
    return { items, ingredients, vendors, purchases, moves };
  }, [store.id]);
  useLive(store.id, data.reload);
  const [adjust, setAdjust] = useState<{ kind: "item" | "ingredient"; id: string; name: string; unit: string } | null>(null);
  const [buying, setBuying] = useState(false);

  const items = useMemo(() => (data.data?.items ?? []).filter((i) => i.track_stock), [data.data]);
  const ingredients = useMemo(() => data.data?.ingredients ?? [], [data.data]);
  const alerts = [...items.filter((i) => low(Number(i.stock ?? 0), Number(i.low_stock ?? 0))), ...ingredients.filter((g) => low(g.stock, g.low_stock))];
  const expiring = (data.data?.items ?? []).filter((i) => { const d = daysTo(i.expiry); return d !== null && d <= 30; }).sort((a, b) => (a.expiry ?? "").localeCompare(b.expiry ?? ""));
  const stockValue = items.reduce((a, i) => a + Math.max(0, Number(i.stock ?? 0)) * (Number(i.cost) || 0), 0) + ingredients.reduce((a, g) => a + Math.max(0, g.stock) * g.cost, 0);
  const names = useMemo(() => new Map([...(data.data?.items ?? []).map((i) => [i.id, i.name] as const), ...ingredients.map((g) => [g.id, g.name] as const)]), [data.data, ingredients]);

  if (data.loading && !data.data) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (data.error) return <EmptyState icon={<Boxes className="size-6" />} title="Inventory isn't ready" text={data.error} />;

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Stock goes down by itself with every bill (and by recipe for raw materials). Record purchases to add stock. Turn on 'Track stock' on an item in Menu."
        actions={<Button onClick={() => setBuying(true)} data-testid="new-purchase"><ShoppingCart className="size-4" /> Record purchase</Button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Tracked items" value={`${items.length + ingredients.length}`} icon={<Package className="size-5" />} trend={`${items.length} menu · ${ingredients.length} raw`} />
        <StatCard label="Low or out of stock" value={`${alerts.length}`} icon={<AlertTriangle className="size-5" />} tone="pink" />
        <StatCard label="Stock value (at cost)" value={inr(stockValue)} icon={<Boxes className="size-5" />} tone="purple" />
      </div>

      {(alerts.length > 0 || expiring.length > 0) && (
        <Card className="mb-4 space-y-1 bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" data-testid="stock-alerts">
          {alerts.map((a) => {
            const s = "track_stock" in a ? Number((a as Item).stock ?? 0) : (a as Ingredient).stock;
            return <p key={a.id}><AlertTriangle className="mr-1 inline size-4" /><b>{a.name}</b>: {s <= 0 ? "out of stock" : `only ${s} left`}</p>;
          })}
          {expiring.map((i) => { const d = daysTo(i.expiry)!; return <p key={i.id}><CalendarClock className="mr-1 inline size-4" /><b>{i.name}</b>{i.batch ? ` (batch ${i.batch})` : ""}: {d < 0 ? `expired ${-d} days ago` : d === 0 ? "expires today" : `expires in ${d} days`}</p>; })}
        </Card>
      )}

      <div className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto">
        {([["stock", "Menu stock", Package], ["ingredients", "Raw materials", Boxes], ["purchases", "Purchases", ShoppingCart], ["vendors", "Suppliers", Truck], ["log", "Stock log", History]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cn("flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold", tab === id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {tab === "stock" && (
        items.length === 0 ? (
          <EmptyState icon={<Package className="size-6" />} title="No items track stock yet" text="Open an item in Menu, switch on 'Track stock' and enter the opening stock." />
        ) : (
          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm" data-testid="stock-table">
              <thead className="bg-mist/60 text-left text-xs text-ink/50"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">In stock</th><th className="px-3 py-2 text-right">Alert at</th><th className="px-3 py-2" /></tr></thead>
              <tbody>
                {items.map((i) => {
                  const s = Number(i.stock ?? 0);
                  const st = low(s, Number(i.low_stock ?? 0));
                  return (
                    <tr key={i.id} className="border-t border-ink/5">
                      <td className="px-3 py-2">{i.name} {st && <Badge tone={st === "out" ? "red" : "amber"}>{st === "out" ? "Out" : "Low"}</Badge>}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{s} {i.unit && i.unit !== "pcs" ? i.unit : ""}</td>
                      <td className="px-3 py-2 text-right text-ink/50">{i.low_stock || "—"}</td>
                      <td className="px-3 py-2 text-right"><Button size="sm" variant="secondary" onClick={() => setAdjust({ kind: "item", id: i.id, name: i.name, unit: i.unit ?? "pcs" })}>Adjust</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )
      )}

      {tab === "ingredients" && <Ingredients storeId={store.id} rows={ingredients} onAdjust={(g) => setAdjust({ kind: "ingredient", id: g.id, name: g.name, unit: g.unit })} onChange={data.reload} />}

      {tab === "purchases" && (
        (data.data?.purchases ?? []).length === 0 ? (
          <EmptyState icon={<ShoppingCart className="size-6" />} title="No purchases yet" text="Record what you buy from suppliers to add stock and track spending." />
        ) : (
          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-mist/60 text-left text-xs text-ink/50"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2">Items</th><th className="px-3 py-2 text-right">Total</th><th /></tr></thead>
              <tbody>
                {(data.data?.purchases ?? []).map((p) => (
                  <tr key={p.id} className="border-t border-ink/5">
                    <td className="px-3 py-2 text-ink/60">{new Date(p.created_at).toLocaleDateString("en-IN")}</td>
                    <td className="px-3 py-2">{p.vendor_name || "—"}{p.bill_no && <span className="text-ink/40"> · {p.bill_no}</span>} {!p.paid && <Badge tone="amber">Unpaid</Badge>}</td>
                    <td className="px-3 py-2 text-ink/60">{p.lines.map((l) => `${l.qty} ${l.name}`).join(", ")}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{inr(p.total)}</td>
                    <td className="px-3 py-2 text-right">
                      <button className="p-1 text-ink/30 hover:text-red-500" aria-label="Delete purchase" onClick={async () => { if (!confirm("Delete this purchase? Its stock is taken back out.")) return; try { await deletePurchase(p); data.reload(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {tab === "vendors" && <Vendors storeId={store.id} rows={data.data?.vendors ?? []} onChange={data.reload} />}

      {tab === "log" && (
        <Card className="overflow-hidden p-0">
          <div className="flex justify-end p-2">
            <button className="text-xs font-semibold text-zpurple" onClick={() => downloadCsv("stock_log", [["Time", "Item", "Change", "Reason", "Ref"], ...(data.data?.moves ?? []).map((m) => [new Date(m.created_at).toLocaleString("en-IN"), names.get(m.item_id ?? m.ingredient_id ?? "") ?? "(deleted)", m.qty, m.reason, m.ref])])}>Download CSV</button>
          </div>
          <table className="w-full text-sm">
            <tbody>
              {(data.data?.moves ?? []).slice(0, 300).map((m) => (
                <tr key={m.id} className="border-t border-ink/5">
                  <td className="px-3 py-1.5 text-ink/50">{new Date(m.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="px-3 py-1.5">{names.get(m.item_id ?? m.ingredient_id ?? "") ?? "(deleted)"}</td>
                  <td className={cn("px-3 py-1.5 text-right font-bold tabular-nums", m.qty < 0 ? "text-red-600" : "text-emerald-600")}>{m.qty > 0 ? "+" : ""}{Math.round(m.qty * 1000) / 1000}</td>
                  <td className="px-3 py-1.5 text-ink/55">{m.reason}{m.ref && ` · ${m.ref}`}</td>
                </tr>
              ))}
              {!(data.data?.moves ?? []).length && <tr><td className="p-6 text-center text-ink/40">No stock changes yet</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={!!adjust} onClose={() => setAdjust(null)} title={adjust ? `Adjust ${adjust.name}` : ""}>
        {adjust && <Adjust storeId={store.id} target={adjust} onDone={() => { setAdjust(null); data.reload(); }} />}
      </Modal>
      <Modal open={buying} onClose={() => setBuying(false)} title="Record purchase" wide>
        {buying && <PurchaseForm storeId={store.id} items={data.data?.items ?? []} ingredients={ingredients} vendors={data.data?.vendors ?? []} onDone={() => { setBuying(false); data.reload(); }} />}
      </Modal>
    </div>
  );
}

function Adjust({ storeId, target, onDone }: { storeId: string; target: { kind: "item" | "ingredient"; id: string; unit: string }; onDone: () => void }) {
  const [qty, setQty] = useState("");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [reason, setReason] = useState("Wastage");
  const [busy, setBusy] = useState(false);
  async function save() {
    const n = Number(qty);
    if (!(n > 0)) return toast.error("Enter a quantity");
    setBusy(true);
    try {
      await adjustStock(storeId, { [target.kind === "item" ? "item_id" : "ingredient_id"]: target.id, qty: dir * n, reason });
      toast.success("Stock updated");
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => { setDir(1); setReason("Stock count"); }} className={cn("rounded-xl py-2 font-bold", dir === 1 ? "bg-emerald-500 text-white" : "bg-mist")}>+ Add</button>
        <button onClick={() => { setDir(-1); setReason("Wastage"); }} className={cn("rounded-xl py-2 font-bold", dir === -1 ? "bg-red-500 text-white" : "bg-mist")}>− Remove</button>
      </div>
      <Field label={`Quantity (${target.unit})`}><Input type="number" inputMode="decimal" step="any" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus data-testid="adjust-qty" /></Field>
      <Field label="Reason">
        <div className="flex flex-wrap gap-1.5">
          {(dir === 1 ? ["Stock count", "Opening stock", "Returned"] : ["Wastage", "Expired", "Staff meal", "Stock count", "Damaged"]).map((r) => (
            <button key={r} onClick={() => setReason(r)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", reason === r ? "bg-ink text-white" : "bg-mist text-ink/60")}>{r}</button>
          ))}
        </div>
      </Field>
      <Button className="w-full" onClick={save} loading={busy} data-testid="adjust-save">Save</Button>
    </div>
  );
}

function Ingredients({ storeId, rows, onAdjust, onChange }: { storeId: string; rows: Ingredient[]; onAdjust: (g: Ingredient) => void; onChange: () => void }) {
  const [edit, setEdit] = useState<Partial<Ingredient> | null>(null);
  async function save() {
    if (!edit?.name?.trim()) return toast.error("Name the raw material");
    try {
      await saveIngredient({ ...edit, name: edit.name.trim(), stock: edit.id ? undefined : Number(edit.stock) || 0, low_stock: Number(edit.low_stock) || 0, cost: Number(edit.cost) || 0, store_id: storeId } as Partial<Ingredient> & { store_id: string });
      setEdit(null);
      onChange();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }
  return (
    <>
      <div className="mb-3 flex justify-between gap-2">
        <p className="text-sm text-ink/55">Raw materials like milk, flour or cheese. Link them to dishes with a recipe (Menu → item → Recipe) and they go down with every sale.</p>
        <Button size="sm" onClick={() => setEdit({ unit: "kg" })} data-testid="add-ingredient"><Plus className="size-4" /> Add</Button>
      </div>
      {rows.length === 0 ? <EmptyState icon={<Boxes className="size-6" />} title="No raw materials" text="Add the things you buy and cook with." /> : (
        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-mist/60 text-left text-xs text-ink/50"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2 text-right">Stock</th><th className="px-3 py-2 text-right">Cost / unit</th><th /></tr></thead>
            <tbody>
              {rows.map((g) => { const st = low(g.stock, g.low_stock); return (
                <tr key={g.id} className="border-t border-ink/5">
                  <td className="px-3 py-2"><button className="font-semibold hover:text-zpurple" onClick={() => setEdit(g)}>{g.name}</button> {st && <Badge tone={st === "out" ? "red" : "amber"}>{st === "out" ? "Out" : "Low"}</Badge>}</td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums">{Math.round(g.stock * 1000) / 1000} {g.unit}</td>
                  <td className="px-3 py-2 text-right text-ink/55">{inr(g.cost)}</td>
                  <td className="px-3 py-2 text-right"><Button size="sm" variant="secondary" onClick={() => onAdjust(g)}>Adjust</Button></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit raw material" : "Add raw material"}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus data-testid="ing-name" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Unit"><select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
              <Field label="Cost per unit (₹)"><Input type="number" inputMode="decimal" value={edit.cost ?? ""} onChange={(e) => setEdit({ ...edit, cost: e.target.value as unknown as number })} /></Field>
              {!edit.id && <Field label="Opening stock"><Input type="number" inputMode="decimal" step="any" value={edit.stock ?? ""} onChange={(e) => setEdit({ ...edit, stock: e.target.value as unknown as number })} data-testid="ing-stock" /></Field>}
              <Field label="Alert when below"><Input type="number" inputMode="decimal" step="any" value={edit.low_stock ?? ""} onChange={(e) => setEdit({ ...edit, low_stock: e.target.value as unknown as number })} /></Field>
            </div>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={save} data-testid="ing-save">Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Delete this raw material?")) return; try { await deleteIngredient(edit.id!); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function Vendors({ storeId, rows, onChange }: { storeId: string; rows: Vendor[]; onChange: () => void }) {
  const [edit, setEdit] = useState<Partial<Vendor> | null>(null);
  return (
    <>
      <div className="mb-3 flex justify-end"><Button size="sm" onClick={() => setEdit({})}><Plus className="size-4" /> Add supplier</Button></div>
      {rows.length === 0 ? <EmptyState icon={<Truck className="size-6" />} title="No suppliers" text="Save the people you buy from, with their phone and GSTIN." /> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {rows.map((v) => (
            <Card key={v.id} className="flex items-center justify-between p-3">
              <button className="text-left" onClick={() => setEdit(v)}><p className="font-semibold">{v.name}</p><p className="text-xs text-ink/50">{[v.phone, v.gstin].filter(Boolean).join(" · ")}</p></button>
              {v.phone && <a className="text-xs font-semibold text-zpurple" href={`https://wa.me/91${v.phone.replace(/\D/g, "").slice(-10)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit supplier" : "Add supplier"}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Phone"><Input type="tel" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="GSTIN"><Input className="uppercase" value={edit.gstin ?? ""} onChange={(e) => setEdit({ ...edit, gstin: e.target.value.toUpperCase() })} /></Field>
            <Field label="Address"><Input value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={async () => { if (!edit.name?.trim()) return toast.error("Add a name"); try { await saveVendor({ ...edit, name: edit.name.trim(), store_id: storeId }); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); } }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Delete this supplier?")) return; try { await deleteVendor(edit.id!); setEdit(null); onChange(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function PurchaseForm({ storeId, items, ingredients, vendors, onDone }: { storeId: string; items: Item[]; ingredients: Ingredient[]; vendors: Vendor[]; onDone: () => void }) {
  const options = useMemo(() => [
    ...ingredients.map((g) => ({ v: `ingredient:${g.id}`, name: g.name, unit: g.unit, cost: g.cost })),
    ...items.filter((i) => i.track_stock).map((i) => ({ v: `item:${i.id}`, name: i.name, unit: i.unit ?? "pcs", cost: Number(i.cost) || 0 })),
  ], [items, ingredients]);
  const [vendor, setVendor] = useState("");
  const [billNo, setBillNo] = useState("");
  const [paid, setPaid] = useState(true);
  const [lines, setLines] = useState<{ v: string; qty: string; cost: string }[]>([{ v: "", qty: "", cost: "" }]);
  const [busy, setBusy] = useState(false);
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0);

  async function save() {
    const clean: PurchaseLine[] = lines.filter((l) => l.v && Number(l.qty) > 0).map((l) => {
      const [kind, id] = l.v.split(":");
      return { kind: kind as PurchaseLine["kind"], ref_id: id, name: options.find((o) => o.v === l.v)?.name ?? "", qty: Number(l.qty), cost: Number(l.cost) || 0 };
    });
    if (!clean.length) return toast.error("Add at least one thing you bought");
    setBusy(true);
    try {
      const v = vendors.find((x) => x.id === vendor);
      await savePurchase({ store_id: storeId, vendor_id: v?.id ?? null, vendor_name: v?.name ?? "", bill_no: billNo.trim(), lines: clean, total: Math.round(total * 100) / 100, paid, note: "" });
      toast.success("Purchase saved, stock added");
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!options.length) return <p className="text-sm text-ink/60">First add raw materials (Inventory → Raw materials) or switch on &quot;Track stock&quot; on menu items.</p>;
  return (
    <div className="space-y-3 text-sm" data-testid="purchase-form">
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Supplier"><select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">—</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
        <Field label="Their bill no."><Input value={billNo} onChange={(e) => setBillNo(e.target.value)} /></Field>
        <Field label="Paid?"><select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={paid ? "y" : "n"} onChange={(e) => setPaid(e.target.value === "y")}><option value="y">Paid</option><option value="n">Not paid yet</option></select></Field>
      </div>
      {lines.map((l, i) => {
        const o = options.find((x) => x.v === l.v);
        return (
          <div key={i} className="grid grid-cols-[1fr_80px_90px_auto] items-center gap-2">
            <select className="h-10 rounded-xl border border-ink/10 bg-white px-2" value={l.v} onChange={(e) => { const opt = options.find((x) => x.v === e.target.value); setLines(lines.map((x, j) => (j === i ? { ...x, v: e.target.value, cost: x.cost || (opt?.cost ? String(opt.cost) : "") } : x))); }} data-testid="purchase-item">
              <option value="">Choose…</option>
              {options.map((x) => <option key={x.v} value={x.v}>{x.name} ({x.unit})</option>)}
            </select>
            <Input className="h-10" type="number" step="any" inputMode="decimal" placeholder={o?.unit ?? "Qty"} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} data-testid="purchase-qty" />
            <Input className="h-10" type="number" step="any" inputMode="decimal" placeholder="₹ / unit" value={l.cost} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} />
            <button className="p-1 text-ink/30 hover:text-red-500" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 className="size-4" /></button>
          </div>
        );
      })}
      <button className="text-xs font-semibold text-zpurple" onClick={() => setLines([...lines, { v: "", qty: "", cost: "" }])}><Plus className="inline size-3" /> Add line</button>
      <div className="flex items-center justify-between border-t border-ink/5 pt-3">
        <b className="text-lg">Total {inr(total)}</b>
        <Button onClick={save} loading={busy} data-testid="purchase-save">Save purchase</Button>
      </div>
    </div>
  );
}
