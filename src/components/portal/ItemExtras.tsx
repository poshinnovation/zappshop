"use client";

import { ChevronDown, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Field, Input, Select, Toggle } from "@/components/ui";
import { GST_RATES } from "@/lib/gst";
import type { AddonGroup, Ingredient, Item, Store } from "@/lib/types";
import { cn } from "@/lib/utils";

export const UNITS = ["pcs", "plate", "kg", "g", "l", "ml", "m", "box", "pack", "dozen", "hour", "session"];

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

/** GST, codes, stock, kitchen section, add-ons and recipe for one item. */
export function ItemExtras({ draft, setDraft, store, ingredients, items = [] }: { draft: Partial<Item>; setDraft: (d: Partial<Item>) => void; store: Store; ingredients: Ingredient[]; items?: Item[] }) {
  const [open, setOpen] = useState(!!(draft.tax_rate !== undefined && draft.tax_rate !== null) || !!draft.hsn || !!draft.addons?.length || !!draft.track_stock);
  const stations = store.settings?.stations ?? [];
  const groups = draft.addons ?? [];
  const setGroups = (g: AddonGroup[]) => setDraft({ ...draft, addons: g });
  const recipe = draft.recipe ?? [];
  const retail = ["retail", "grocery", "pharmacy"].includes(store.business_type);

  return (
    <div className="rounded-2xl border border-ink/10" data-testid="item-extras">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between p-3 text-sm font-bold">
        <span>GST, codes, stock & add-ons <span className="font-medium text-ink/45">(optional)</span></span>
        <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 border-t border-ink/5 p-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="GST %">
              <Select value={draft.tax_rate === null || draft.tax_rate === undefined ? "" : String(draft.tax_rate)} onChange={(e) => setDraft({ ...draft, tax_rate: numOrNull(e.target.value) })} data-testid="item-gst">
                <option value="">Store default ({store.tax_rate}%)</option>
                {GST_RATES.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
              </Select>
            </Field>
            <Field label={retail ? "HSN code" : "HSN / SAC"}><Input value={draft.hsn ?? ""} onChange={(e) => setDraft({ ...draft, hsn: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder={retail ? "e.g. 3004" : "e.g. 996331"} /></Field>
            <Field label="Unit">
              <Select value={draft.unit ?? "pcs"} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} data-testid="item-unit">
                {UNITS.map((u) => <option key={u} value={u}>{u}{["kg", "g", "l", "ml", "m"].includes(u) ? " (loose, decimals)" : ""}</option>)}
              </Select>
            </Field>
            <Field label="Short code" hint="Type it at the counter"><Input value={draft.code ?? ""} onChange={(e) => setDraft({ ...draft, code: e.target.value.trim().slice(0, 12) })} placeholder="e.g. MC" /></Field>
            <Field label="Barcode"><Input value={draft.barcode ?? ""} onChange={(e) => setDraft({ ...draft, barcode: e.target.value.trim().slice(0, 40) })} placeholder="Scan or type" /></Field>
            {stations.length > 0 && (
              <Field label="Kitchen section">
                <Select value={draft.station ?? ""} onChange={(e) => setDraft({ ...draft, station: e.target.value })}>
                  <option value="">Main kitchen</option>
                  {stations.map((st) => <option key={st} value={st}>{st}</option>)}
                </Select>
              </Field>
            )}
            <Field label="MRP ₹"><Input type="number" min="0" step="0.01" value={draft.mrp ?? ""} onChange={(e) => setDraft({ ...draft, mrp: numOrNull(e.target.value) })} /></Field>
            <Field label="Cost ₹" hint="For profit reports"><Input type="number" min="0" step="0.01" value={draft.cost ?? ""} onChange={(e) => setDraft({ ...draft, cost: numOrNull(e.target.value) })} /></Field>
          </div>

          <div className="space-y-2 rounded-xl bg-mist/60 p-3">
            <Toggle checked={!!draft.track_stock} onChange={(v) => setDraft({ ...draft, track_stock: v })} label="Track stock (sold out automatically at 0)" />
            {draft.track_stock && (
              <div className="grid grid-cols-2 gap-3">
                {draft.id ? (
                  <Field label="In stock"><p className="flex h-10 items-center text-sm font-bold">{Number(draft.stock ?? 0)} <span className="ml-1 text-xs font-medium text-ink/45">· change it in Inventory</span></p></Field>
                ) : (
                  <Field label="Opening stock"><Input type="number" min="0" step="0.001" value={draft.stock ?? ""} onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) || 0 })} /></Field>
                )}
                <Field label="Alert at"><Input type="number" min="0" step="0.001" value={draft.low_stock ?? ""} onChange={(e) => setDraft({ ...draft, low_stock: Number(e.target.value) || 0 })} placeholder="e.g. 5" /></Field>
              </div>
            )}
            {(store.business_type === "pharmacy" || draft.batch || draft.expiry) && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Batch no."><Input value={draft.batch ?? ""} onChange={(e) => setDraft({ ...draft, batch: e.target.value })} /></Field>
                <Field label="Expiry"><Input type="date" value={draft.expiry ?? ""} onChange={(e) => setDraft({ ...draft, expiry: e.target.value || null })} /></Field>
              </div>
            )}
          </div>

          <div data-testid="addons-editor">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Add-ons & choices</p>
              <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => setGroups([...groups, { name: groups.length ? "" : "Extras", min: 0, max: 3, options: [{ name: "", price: 0 }] }])} data-testid="addon-group-add">
                <Plus className="inline size-3" /> Add a choice
              </button>
            </div>
            <p className="text-xs text-ink/50">E.g. “Extra toppings” (up to 3, each +₹30) or “Spice level” (pick 1, free).</p>
            {groups.map((g, gi) => (
              <div key={gi} className="mt-2 space-y-2 rounded-xl border border-ink/10 p-2.5">
                <div className="flex items-center gap-2">
                  <Input className="flex-1" placeholder="Choice name, e.g. Extra toppings" value={g.name} onChange={(e) => setGroups(groups.map((x, j) => (j === gi ? { ...x, name: e.target.value } : x)))} />
                  <button type="button" onClick={() => setGroups(groups.filter((_, j) => j !== gi))} className="rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove choice"><Trash2 className="size-4" /></button>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink/60">
                  Pick at least <Input className="h-8 w-14" type="number" min="0" value={g.min} onChange={(e) => setGroups(groups.map((x, j) => (j === gi ? { ...x, min: Math.max(0, Number(e.target.value) || 0) } : x)))} />
                  up to <Input className="h-8 w-14" type="number" min="0" value={g.max} onChange={(e) => setGroups(groups.map((x, j) => (j === gi ? { ...x, max: Math.max(0, Number(e.target.value) || 0) } : x)))} />
                  <span className="text-ink/40">(1 = pick one)</span>
                </div>
                {g.options.map((o, oi) => (
                  <div key={oi} className="flex items-center gap-2">
                    <Input className="flex-1" placeholder="Option, e.g. Cheese" value={o.name} onChange={(e) => setGroups(groups.map((x, j) => (j === gi ? { ...x, options: x.options.map((y, k) => (k === oi ? { ...y, name: e.target.value } : y)) } : x)))} />
                    <Input className="w-24" type="number" min="0" step="0.01" placeholder="+₹" value={o.price || ""} onChange={(e) => setGroups(groups.map((x, j) => (j === gi ? { ...x, options: x.options.map((y, k) => (k === oi ? { ...y, price: Number(e.target.value) || 0 } : y)) } : x)))} />
                    <button type="button" onClick={() => setGroups(groups.map((x, j) => (j === gi ? { ...x, options: x.options.filter((_, k) => k !== oi) } : x)))} className="rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove option"><X className="size-4" /></button>
                  </div>
                ))}
                <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => setGroups(groups.map((x, j) => (j === gi ? { ...x, options: [...x.options, { name: "", price: 0 }] } : x)))}><Plus className="inline size-3" /> Add option</button>
              </div>
            ))}
          </div>

          {ingredients.length > 0 && (
            <div data-testid="recipe-editor">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Recipe (raw materials used per 1 sold)</p>
                <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => setDraft({ ...draft, recipe: [...recipe, { ingredient_id: ingredients[0].id, qty: 0 }] })}><Plus className="inline size-3" /> Add</button>
              </div>
              {recipe.map((r, i) => {
                const g = ingredients.find((x) => x.id === r.ingredient_id);
                return (
                  <div key={i} className="mt-2 flex items-center gap-2">
                    <Select className="flex-1" value={r.ingredient_id} onChange={(e) => setDraft({ ...draft, recipe: recipe.map((x, j) => (j === i ? { ...x, ingredient_id: e.target.value } : x)) })}>
                      {ingredients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </Select>
                    <Input className="w-24" type="number" min="0" step="0.001" value={r.qty || ""} onChange={(e) => setDraft({ ...draft, recipe: recipe.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)) })} />
                    <span className="w-8 text-xs text-ink/50">{g?.unit}</span>
                    <button type="button" onClick={() => setDraft({ ...draft, recipe: recipe.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove"><X className="size-4" /></button>
                  </div>
                );
              })}
            </div>
          )}

          {items.length > 1 && (
            <div data-testid="combo-editor">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Combo / meal deal (items inside)</p>
                <button type="button" className="text-xs font-semibold text-zpurple" onClick={() => { const first = items.find((x) => x.id !== draft.id && !x.combo?.length); if (first) setDraft({ ...draft, combo: [...(draft.combo ?? []), { item_id: first.id, name: first.name, qty: 1 }] }); }} data-testid="combo-add"><Plus className="inline size-3" /> Add item</button>
              </div>
              <p className="text-xs text-ink/50">Sold at this item&apos;s price. The kitchen sees what&apos;s inside and stock of each item is used.</p>
              {(draft.combo ?? []).map((c, i) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <Select className="flex-1" value={c.item_id} onChange={(e) => { const it = items.find((x) => x.id === e.target.value); setDraft({ ...draft, combo: (draft.combo ?? []).map((x, j) => (j === i ? { ...x, item_id: e.target.value, name: it?.name ?? x.name } : x)) }); }}>
                    {items.filter((x) => x.id !== draft.id && !x.combo?.length).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </Select>
                  <Input className="w-20" type="number" min="1" step="1" value={c.qty || ""} onChange={(e) => setDraft({ ...draft, combo: (draft.combo ?? []).map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)) })} aria-label="Quantity" />
                  <button type="button" onClick={() => setDraft({ ...draft, combo: (draft.combo ?? []).filter((_, j) => j !== i) })} className="rounded-lg p-2 text-ink/35 hover:text-red-500" aria-label="Remove"><X className="size-4" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Clean up add-on groups and recipe before saving. Returns an error message or null. */
export function cleanExtras(d: Partial<Item>): { patch: Partial<Item>; error: string | null } {
  const addons = (d.addons ?? [])
    .map((g) => ({ name: g.name.trim(), min: Math.max(0, Math.floor(g.min || 0)), max: Math.max(0, Math.floor(g.max || 0)), options: g.options.filter((o) => o.name.trim()).map((o) => ({ name: o.name.trim(), price: Math.max(0, Number(o.price) || 0) })) }))
    .filter((g) => g.name || g.options.length);
  for (const g of addons) {
    if (!g.name) return { patch: {}, error: "Each add-on choice needs a name" };
    if (!g.options.length) return { patch: {}, error: `Add options to “${g.name}”` };
    if (g.max > 0 && g.min > g.max) return { patch: {}, error: `“${g.name}”: “at least” is more than “up to”` };
    if (g.min > g.options.length) return { patch: {}, error: `“${g.name}” has fewer options than customers must pick` };
  }
  if (new Set(addons.map((g) => g.name.toLowerCase())).size !== addons.length) return { patch: {}, error: "Two add-on choices have the same name" };
  const recipe = (d.recipe ?? []).filter((r) => r.ingredient_id && r.qty > 0);
  const combo = (d.combo ?? []).filter((c) => c.item_id && c.item_id !== d.id && c.qty > 0).map((c) => ({ item_id: c.item_id, name: c.name, qty: Math.floor(c.qty) }));
  return { patch: { addons, recipe, ...(combo.length || d.combo ? { combo } : {}) }, error: null };
}
