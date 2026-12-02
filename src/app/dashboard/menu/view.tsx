"use client";

import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { ImagePicker } from "@/components/ImagePicker";
import { useStore } from "@/components/portal/StoreContext";
import { itemEmoji } from "@/components/store/emoji";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, toast, Toggle } from "@/components/ui";
import { deleteCategory, deleteItem, listCategories, listItems, saveCategory, saveItem } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { Category, Item } from "@/lib/types";
import { activePlan, cn, inr, PLANS } from "@/lib/utils";

type Draft = Partial<Item> & { priceText?: string };

export default function MenuPage() {
  const { store } = useStore();
  const { data, reload, loading } = useAsync(async () => {
    const [categories, items] = await Promise.all([listCategories(store.id), listItems(store.id)]);
    return { categories, items };
  }, [store.id]);
  const [filter, setFilter] = useState<string>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [catDraft, setCatDraft] = useState<Partial<Category> | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading && !data) return <Spinner />;
  const categories = data?.categories ?? [];
  const items = data?.items ?? [];
  const limit = PLANS[activePlan(store)].items;
  const shown = filter === "all" ? items : items.filter((i) => (filter === "none" ? !i.category_id : i.category_id === filter));
  const showProducts = store.business_type === "retail" || store.business_type === "grocery" || store.business_type === "pharmacy";

  async function submitItem() {
    if (!draft) return;
    const price = Number(draft.priceText ?? draft.price);
    if (!draft.name?.trim() || !(price >= 0)) return toast.error("Name and price are required");
    if (!draft.id && items.length >= limit) return toast.error(`Your ${PLANS[activePlan(store)].name} plan allows ${limit} items. Upgrade to add more.`);
    setSaving(true);
    try {
      const { priceText: _ignored, ...rest } = draft;
      void _ignored;
      await saveItem({
        description: "", image_url: "", is_veg: null, available: true, category_id: null, sort: items.length,
        ...rest, name: draft.name.trim(), price, store_id: store.id,
      });
      toast.success(draft.id ? "Item updated" : "Item added");
      setDraft(null);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function moveCat(c: Category, dir: -1 | 1) {
    const idx = categories.findIndex((x) => x.id === c.id);
    const other = categories[idx + dir];
    if (!other) return;
    await Promise.all([saveCategory({ ...c, sort: other.sort }), saveCategory({ ...other, sort: c.sort })]);
    reload();
  }

  return (
    <div>
      <PageHeader
        title={showProducts ? "Products" : "Menu"}
        subtitle={`${items.length} of ${limit === Infinity ? "unlimited" : limit} items used on the ${PLANS[activePlan(store)].name} plan`}
        actions={
          <>
            <Button variant="outline" onClick={() => setCatDraft({ name: "" })}><Plus className="size-4" /> Category</Button>
            <Button onClick={() => setDraft({ category_id: filter !== "all" && filter !== "none" ? filter : categories[0]?.id ?? null, available: true })}><Plus className="size-4" /> Add item</Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit p-3">
          <p className="px-2 pb-2 text-xs font-bold uppercase tracking-wide text-ink/45">Categories</p>
          {[{ id: "all", name: `All items`, count: items.length }, ...categories.map((c) => ({ id: c.id, name: c.name, count: items.filter((i) => i.category_id === c.id).length }))].map((c) => {
            const cat = categories.find((x) => x.id === c.id);
            return (
              <div key={c.id} className={cn("group flex items-center gap-1 rounded-xl px-2 py-1.5", filter === c.id ? "bg-zpink-50" : "hover:bg-mist")}>
                <button onClick={() => setFilter(c.id)} className={cn("flex-1 truncate text-left text-sm font-semibold", filter === c.id ? "text-zpurple" : "text-ink/70")}>
                  {c.name} <span className="text-xs font-medium text-ink/35">{c.count}</span>
                </button>
                {cat && (
                  <span className="hidden items-center gap-0.5 group-hover:flex">
                    <button className="rounded p-1 hover:bg-white" onClick={() => moveCat(cat, -1)} aria-label="Move up"><ArrowUp className="size-3.5" /></button>
                    <button className="rounded p-1 hover:bg-white" onClick={() => moveCat(cat, 1)} aria-label="Move down"><ArrowDown className="size-3.5" /></button>
                    <button className="rounded p-1 hover:bg-white" onClick={() => setCatDraft(cat)} aria-label="Rename"><Pencil className="size-3.5" /></button>
                  </span>
                )}
              </div>
            );
          })}
          {items.some((i) => !i.category_id) && (
            <button onClick={() => setFilter("none")} className={cn("w-full rounded-xl px-2 py-1.5 text-left text-sm font-semibold", filter === "none" ? "bg-zpink-50 text-zpurple" : "text-ink/50 hover:bg-mist")}>
              Uncategorised
            </button>
          )}
        </Card>

        <div>
          {shown.length === 0 ? (
            <EmptyState icon={<UtensilsCrossed className="size-6" />} title="No items here yet" text="Add your first item with a price, photo and description." action={<Button onClick={() => setDraft({ category_id: categories[0]?.id ?? null, available: true })}><Plus className="size-4" /> Add item</Button>} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((it, i) => (
                <motion.div key={it.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <Card className={cn("group flex gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-lg", !it.available && "opacity-60")}>
                    {it.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.image_url} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-zpink-50 to-purple-50 text-4xl">{itemEmoji(it.name)}</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold leading-tight">
                          {it.is_veg !== null && <span className={cn("mr-1.5 inline-block size-2.5 rounded-sm ring-2 ring-offset-1", it.is_veg ? "bg-emerald-500 ring-emerald-500" : "bg-red-500 ring-red-500")} />}
                          {it.name}
                        </p>
                        <p className="shrink-0 font-bold text-zpurple">{inr(it.price)}</p>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-ink/50">{it.description}</p>
                      <div className="mt-2 flex items-center justify-between">
                        {it.available ? <Badge tone="green">Available</Badge> : <Badge tone="gray">Sold out</Badge>}
                        <span className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                          <button className="rounded-lg p-1.5 hover:bg-mist" onClick={() => setDraft({ ...it, priceText: String(it.price) })} aria-label="Edit"><Pencil className="size-4" /></button>
                          <button
                            className="rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                            aria-label="Delete"
                            onClick={async () => {
                              if (!confirm(`Delete “${it.name}”?`)) return;
                              await deleteItem(it.id);
                              reload();
                            }}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </span>
                      </div>
                    </div>
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit item" : "Add item"}>
        {draft && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submitItem(); }}>
            <div className="flex gap-4">
              <ImagePicker storeId={store.id} value={draft.image_url ?? ""} onChange={(url) => setDraft({ ...draft, image_url: url })} className="size-28 shrink-0" label="Photo" />
              <div className="flex-1 space-y-3">
                <Field label="Name"><Input required value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Masala Chai" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Price (₹)"><Input required type="number" min="0" step="0.01" value={draft.priceText ?? draft.price ?? ""} onChange={(e) => setDraft({ ...draft, priceText: e.target.value })} /></Field>
                  <Field label="Category">
                    <Select value={draft.category_id ?? ""} onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}>
                      <option value="">None</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </Field>
                </div>
              </div>
            </div>
            <Field label="Description"><Textarea value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="What makes it special?" /></Field>
            <div className="flex flex-wrap items-center gap-5">
              <Toggle checked={draft.available ?? true} onChange={(v) => setDraft({ ...draft, available: v })} label="Available" />
              <Select className="h-9 w-40" value={draft.is_veg === null || draft.is_veg === undefined ? "" : draft.is_veg ? "veg" : "non"} onChange={(e) => setDraft({ ...draft, is_veg: e.target.value === "" ? null : e.target.value === "veg" })}>
                <option value="">No food tag</option>
                <option value="veg">🟢 Veg</option>
                <option value="non">🔴 Non-veg</option>
              </Select>
            </div>
            <Button type="submit" size="lg" className="w-full" loading={saving}>{draft.id ? "Save changes" : "Add item"}</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!catDraft} onClose={() => setCatDraft(null)} title={catDraft?.id ? "Edit category" : "New category"}>
        {catDraft && (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catDraft.name?.trim()) return;
              try {
                await saveCategory({ sort: categories.length, ...catDraft, name: catDraft.name.trim(), store_id: store.id });
                setCatDraft(null);
                reload();
              } catch (err) {
                toast.error(errMsg(err));
              }
            }}
          >
            <Field label="Category name"><Input autoFocus value={catDraft.name ?? ""} onChange={(e) => setCatDraft({ ...catDraft, name: e.target.value })} placeholder="e.g. Hot drinks" /></Field>
            <div className="flex gap-2">
              {catDraft.id && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={async () => {
                    if (!confirm("Delete this category? Items stay, but become uncategorised.")) return;
                    await deleteCategory(catDraft.id!);
                    setCatDraft(null);
                    setFilter("all");
                    reload();
                  }}
                >
                  <Trash2 className="size-4" /> Delete
                </Button>
              )}
              <Button type="submit" className="flex-1">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
