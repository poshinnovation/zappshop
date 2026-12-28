"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Button, Input, Modal } from "@/components/ui";
import { isLoose } from "@/lib/gst";
import type { ChosenAddon, Item, Line, Variant, StoreSettings } from "@/lib/types";
import { cn, inr, lineFor, variantsOf } from "@/lib/utils";

/** Does tapping this item need a choice (size, add-ons, or a weight)? */
export const needsPicker = (it: Item) => variantsOf(it).length > 1 || (it.addons ?? []).some((g) => g.options?.length) || isLoose(it.unit);

/**
 * Choose size, extras, quantity (or weight) and a note for one dish.
 * Used by Quick Bill, the captain app and the customer menu.
 */
export function ItemPicker({ item, onClose, onAdd, accent = "#7e22ce", note = true, settings }: { item: Item | null; onClose: () => void; onAdd: (line: Line) => void; accent?: string; note?: boolean; settings?: StoreSettings }) {
  return (
    <Modal open={!!item} onClose={onClose} title={item ? item.name : ""}>
      {item && <Picker key={item.id} item={item} onAdd={(l) => { onAdd(l); onClose(); }} accent={accent} withNote={note} settings={settings} />}
    </Modal>
  );
}

function Picker({ item, onAdd, accent, withNote, settings }: { item: Item; onAdd: (l: Line) => void; accent: string; withNote: boolean; settings?: StoreSettings }) {
  const sizes = variantsOf(item);
  const groups = (item.addons ?? []).filter((g) => g.options?.length);
  const loose = isLoose(item.unit);
  const [size, setSize] = useState<Variant | null>(sizes[0] ?? null);
  const [chosen, setChosen] = useState<ChosenAddon[]>([]);
  const [qty, setQty] = useState(loose ? "" : "1");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");

  const base = size?.price ?? item.price;
  const extra = chosen.reduce((s, a) => s + a.price, 0);
  const q = Number(qty) || 0;

  function toggle(group: string, max: number, opt: { name: string; price: number }) {
    setErr("");
    setChosen((cur) => {
      const on = cur.some((c) => c.group === group && c.name === opt.name);
      if (on) return cur.filter((c) => !(c.group === group && c.name === opt.name));
      const inGroup = cur.filter((c) => c.group === group);
      // Pick-one groups swap the choice; others stop at max.
      if (max === 1) return [...cur.filter((c) => c.group !== group), { group, name: opt.name, price: opt.price }];
      if (max > 0 && inGroup.length >= max) return cur;
      return [...cur, { group, name: opt.name, price: opt.price }];
    });
  }

  function add() {
    for (const g of groups) {
      const n = chosen.filter((c) => c.group === g.name).length;
      if (n < (g.min || 0)) return setErr(`Choose ${g.min > 1 ? `${g.min} in` : ""} ${g.name}`.replace(/\s+/g, " "));
    }
    if (!(q > 0)) return setErr(loose ? `Enter the ${item.unit}` : "Enter how many");
    const line = lineFor(item, sizes.length ? size : null, chosen, settings);
    line.qty = loose ? Math.round(q * 1000) / 1000 : Math.max(1, Math.floor(q));
    if (text.trim()) line.note = text.trim().slice(0, 100);
    onAdd(line);
  }

  return (
    <div className="space-y-4" data-testid="item-picker">
      {sizes.length > 1 && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Size</p>
          <div className="grid grid-cols-2 gap-2">
            {sizes.map((v) => (
              <button key={v.name} type="button" onClick={() => setSize(v)} className={cn("rounded-2xl border p-3 text-left transition", size?.name === v.name ? "border-2" : "border-ink/10")} style={size?.name === v.name ? { borderColor: accent } : undefined} data-testid="pick-size">
                <p className="font-semibold">{v.name}</p>
                <p className="font-bold" style={{ color: accent }}>{inr(v.price)}</p>
              </button>
            ))}
          </div>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.name}>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">
            {g.name} <span className="font-medium normal-case text-ink/40">{g.min > 0 ? `· pick ${g.min === g.max ? g.min : `at least ${g.min}`}` : "· optional"}{g.max > 1 ? ` · up to ${g.max}` : ""}</span>
          </p>
          <div className="space-y-1.5">
            {g.options.map((o) => {
              const on = chosen.some((c) => c.group === g.name && c.name === o.name);
              return (
                <button key={o.name} type="button" onClick={() => toggle(g.name, g.max, o)} className={cn("flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition", on ? "border-2 font-semibold" : "border-ink/10")} style={on ? { borderColor: accent } : undefined} data-testid="pick-addon">
                  <span className="flex items-center gap-2">
                    <span className={cn("grid size-4 place-items-center border-2", g.max === 1 ? "rounded-full" : "rounded")} style={{ borderColor: on ? accent : "#cbd5e1", background: on ? accent : "transparent" }} />
                    {o.name}
                  </span>
                  <span className="text-ink/55">{o.price ? `+${inr(o.price)}` : "Free"}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-wide text-ink/50">{loose ? `Quantity (${item.unit})` : "Quantity"}</p>
        {loose ? (
          <Input autoFocus className="w-32 text-right" type="number" inputMode="decimal" min="0" step="0.001" placeholder={`e.g. 1.25`} value={qty} onChange={(e) => setQty(e.target.value)} data-testid="pick-qty" />
        ) : (
          <div className="flex items-center rounded-xl ring-1 ring-ink/10">
            <button type="button" className="grid size-10 place-items-center" onClick={() => setQty(String(Math.max(1, q - 1)))} aria-label="One less"><Minus className="size-4" /></button>
            <span className="w-8 text-center font-bold">{q}</span>
            <button type="button" className="grid size-10 place-items-center" onClick={() => setQty(String(q + 1))} aria-label="One more"><Plus className="size-4" /></button>
          </div>
        )}
      </div>
      {withNote && <Input placeholder="Cooking note, e.g. less spicy (optional)" value={text} onChange={(e) => setText(e.target.value)} data-testid="pick-note" />}
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <Button size="lg" className="w-full" onClick={add} style={{ background: accent }} data-testid="pick-add">
        Add · {inr((base + extra) * (q || (loose ? 0 : 1)))}
      </Button>
    </div>
  );
}
