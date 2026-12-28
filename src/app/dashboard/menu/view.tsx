"use client";

import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, Download, FileUp, Pencil, Plus, Trash2, UtensilsCrossed, X } from "lucide-react";
import { useState } from "react";
import { ImagePicker } from "@/components/ImagePicker";
import { PrintMenuButton } from "@/components/portal/PrintMenu";
import { useStore } from "@/components/portal/StoreContext";
import { itemEmoji } from "@/components/store/emoji";
import { itemPhoto } from "@/components/store/photos";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, toast, Toggle } from "@/components/ui";
import { deleteCategory, deleteItem, findDuplicates, importKey, importMenu, mergeDuplicates, listCategories, listItems, saveCategory, saveItem, type MenuImportRow } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cleanExtras, ItemExtras } from "@/components/portal/ItemExtras";
import { listIngredients } from "@/lib/pos";
import { MENU_TEMPLATE, parseMenuCsv } from "@/lib/menu-import";
import type { Category, Item } from "@/lib/types";
import { activePlan, cn, inr, PLANS, priceLabel, variantsOf } from "@/lib/utils";

type SizeRow = { name: string; price: string };
type Draft = Partial<Item> & { priceText?: string; sizes?: SizeRow[] };

const SIZE_PRESETS: { label: string; names: string[] }[] = [
  { label: "Small · Medium · Large", names: ["Small", "Medium", "Large"] },
  { label: "Half · Full", names: ["Half", "Full"] },
  { label: "Regular · Large", names: ["Regular", "Large"] },
  { label: "250 ml · 500 ml · 1 L", names: ["250 ml", "500 ml", "1 L"] },
];

const toDraft = (it: Item): Draft => ({ ...it, priceText: String(it.price), sizes: variantsOf(it).map((v) => ({ name: v.name, price: String(v.price) })) });

export default function MenuPage() {
  const { store } = useStore();
  const { data, reload, loading } = useAsync(async () => {
    const [categories, items, ingredients] = await Promise.all([listCategories(store.id), listItems(store.id), listIngredients(store.id).catch(() => [])]);
    return { categories, items, ingredients };
  }, [store.id]);
  const [filter, setFilter] = useState<string>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [catDraft, setCatDraft] = useState<Partial<Category> | null>(null);
  const [saving, setSaving] = useState(false);
  const [imp, setImp] = useState<{ rows: MenuImportRow[]; errors: string[]; file: string } | null>(null);
  const [importing, setImporting] = useState<number | null>(null);
  const [merging, setMerging] = useState<number | null>(null);

  if (loading && !data) return <Spinner />;
  const categories = data?.categories ?? [];
  const items = data?.items ?? [];
  const limit = PLANS[activePlan(store)].items;
  const shown = filter === "all" ? items : items.filter((i) => (filter === "none" ? !i.category_id : i.category_id === filter));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const have = new Set(items.map((it) => importKey(it.category_id ? catName.get(it.category_id) : "", it.name)));
  const impNew = imp ? imp.rows.filter((r) => !have.has(importKey(r.category, r.name))).length : 0;
  const impUpd = imp ? imp.rows.length - impNew : 0;
  const dupGroups = findDuplicates(items, categories);
  const showProducts = store.business_type === "retail" || store.business_type === "grocery" || store.business_type === "pharmacy";

  const setSizes = (sizes: SizeRow[]) => draft && setDraft({ ...draft, sizes });

  async function submitItem() {
    if (!draft) return;
    const sizeRows = (draft.sizes ?? []).filter((s) => s.name.trim() || s.price.trim());
    if (sizeRows.some((s) => !s.name.trim() || s.price.trim() === "" || !(Number(s.price) >= 0))) return toast.error("Each size needs a name and a price");
    if (new Set(sizeRows.map((s) => s.name.trim().toLowerCase())).size !== sizeRows.length) return toast.error("Two sizes have the same name");
    const variants = sizeRows.map((s) => ({ name: s.name.trim(), price: Number(s.price) }));
    const priceText = draft.priceText ?? (draft.price === undefined ? "" : String(draft.price));
    const price = variants.length ? Math.min(...variants.map((v) => v.price)) : Number(priceText);
    if (!draft.name?.trim() || !(price >= 0) || (!variants.length && priceText.trim() === "")) return toast.error("Name and price are required");
    const extras = cleanExtras(draft);
    if (extras.error) return toast.error(extras.error);
    if (!draft.id && items.length >= limit) return toast.error(`Your ${PLANS[activePlan(store)].name} plan allows ${limit} items. Upgrade to add more.`);
    setSaving(true);
    try {
      const { priceText: _p, sizes: _s, ...rest } = draft;
      void _p;
      void _s;
      // Stock of an existing item changes only through Inventory (so every change is logged).
      if (draft.id) delete (rest as Partial<Item>).stock;
      await saveItem({
        description: "", image_url: "", is_veg: null, available: true, category_id: null, sort: items.length,
        ...rest, ...extras.patch, name: draft.name.trim(), price, variants, store_id: store.id,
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

  async function pickFile(file: File | undefined) {
    if (!file) return;
    const { rows, errors } = parseMenuCsv(await file.text());
    setImp({ rows, errors, file: file.name });
  }

  async function runImport() {
    if (!imp?.rows.length) return;
    if (limit !== Infinity && items.length + impNew > limit) {
      return toast.error(`Your ${PLANS[activePlan(store)].name} plan allows ${limit} items. This file adds ${impNew} new and you already have ${items.length}. Upgrade to import them all.`);
    }
    setImporting(0);
    try {
      const n = await importMenu(store.id, imp.rows, setImporting);
      toast.success([n.added && `Added ${n.added} item${n.added === 1 ? "" : "s"}`, n.updated && `updated ${n.updated}`].filter(Boolean).join(", ") || "Nothing to change");
      setImp(null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setImporting(null);
      reload();
    }
  }

  async function runMerge() {
    if (!confirm(`Merge ${dupGroups.length} dishes that are listed twice? Each keeps its photo and gets the description from its copy; the extra copy is deleted.`)) return;
    setMerging(0);
    try {
      const n = await mergeDuplicates(dupGroups, setMerging);
      toast.success(`Merged: removed ${n} duplicate${n === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setMerging(null);
      reload();
    }
  }

  function downloadSample() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([MENU_TEMPLATE], { type: "text/csv" }));
    a.download = "zappshop-menu-sample.csv";
    a.click();
    URL.revokeObjectURL(a.href);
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
            <PrintMenuButton store={store} categories={categories} items={items} />
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-ink/10 bg-white px-4 text-sm font-semibold transition hover:border-zpurple/40" data-testid="import-menu">
              <FileUp className="size-4" /> Import menu
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <Button variant="outline" onClick={() => setCatDraft({ name: "" })}><Plus className="size-4" /> Category</Button>
            <Button onClick={() => setDraft({ category_id: filter !== "all" && filter !== "none" ? filter : categories[0]?.id ?? null, available: true, sizes: [] })}><Plus className="size-4" /> Add item</Button>
          </>
        }
      />

      {dupGroups.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200" data-testid="dup-banner">
          <p className="flex-1 text-sm text-amber-900">
            <b>{dupGroups.length} dish{dupGroups.length === 1 ? " is" : "es are"} listed twice</b> (same name in the same category). Merge them into one: photos and descriptions are kept.
          </p>
          <Button onClick={runMerge} loading={merging !== null} data-testid="merge-dups">
            {merging !== null ? `Merging… ${merging}/${dupGroups.length}` : "Merge duplicates"}
          </Button>
        </div>
      )}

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
                  <span className="flex items-center gap-0.5 sm:hidden sm:group-hover:flex">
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
            <EmptyState
              icon={<UtensilsCrossed className="size-6" />}
              title="No items here yet"
              text="Add your first item with a price, photo and description, or import a whole menu from a spreadsheet."
              action={<Button onClick={() => setDraft({ category_id: categories[0]?.id ?? null, available: true, sizes: [] })}><Plus className="size-4" /> Add item</Button>}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((it, i) => {
                const sizes = variantsOf(it);
                return (
                  <motion.div key={it.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 20) * 0.03 }}>
                    <Card className={cn("group flex gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-lg", !it.available && "opacity-60")}>
                      {itemPhoto(it) ? (
                        <span className="relative size-20 shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={itemPhoto(it)!} alt="" loading="lazy" className="size-20 rounded-xl object-cover" />
                          {!it.image_url && <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 text-[9px] font-semibold text-white" title="Sample photo. Edit the item to upload your own.">Sample</span>}
                        </span>
                      ) : (
                        <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-zpink-50 to-purple-50 text-4xl">{itemEmoji(it.name)}</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold leading-tight">
                            {it.is_veg !== null && <span className={cn("mr-1.5 inline-block size-2.5 rounded-sm ring-2 ring-offset-1", it.is_veg ? "bg-emerald-500 ring-emerald-500" : "bg-red-500 ring-red-500")} />}
                            {it.name}
                          </p>
                          <p className="shrink-0 font-bold text-zpurple">{priceLabel(it)}</p>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-ink/50">{it.description}</p>
                        {sizes.length > 1 && (
                          <p className="mt-1.5 flex flex-wrap gap-1" data-testid="item-sizes">
                            {sizes.map((v) => (
                              <span key={v.name} className="rounded-md bg-mist px-1.5 py-0.5 text-[11px] font-semibold text-ink/60">{v.name} {inr(v.price)}</span>
                            ))}
                          </p>
                        )}
                        <div className="mt-2 flex items-center justify-between">
                          {it.available ? <Badge tone="green">Available</Badge> : <Badge tone="gray">Sold out</Badge>}
                          <span className="flex gap-1 transition sm:opacity-0 sm:group-hover:opacity-100">
                            <button className="rounded-lg p-1.5 hover:bg-mist" onClick={() => setDraft(toDraft(it))} aria-label="Edit"><Pencil className="size-4" /></button>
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
                );
              })}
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
                  {draft.sizes?.length ? (
                    <Field label="Price (₹)"><p className="flex h-10 items-center text-sm text-ink/50">Set per size below</p></Field>
                  ) : (
                    <Field label="Price (₹)"><Input required type="number" min="0" step="0.01" value={draft.priceText ?? draft.price ?? ""} onChange={(e) => setDraft({ ...draft, priceText: e.target.value })} /></Field>
                  )}
                  <Field label="Category">
                    <Select value={draft.category_id ?? ""} onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}>
                      <option value="">None</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </Field>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-ink/10 p-3" data-testid="sizes-editor">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Sizes <span className="font-medium text-ink/45">(optional)</span></p>
                {!!draft.sizes?.length && (
                  <button type="button" className="text-xs font-semibold text-red-500 hover:underline" onClick={() => setDraft({ ...draft, sizes: [], priceText: draft.sizes?.find((s) => s.price)?.price ?? draft.priceText })}>
                    Remove sizes
                  </button>
                )}
              </div>
              {!draft.sizes?.length ? (
                <>
                  <p className="mt-1 text-xs text-ink/50">Different prices for different sizes? Pick a set or add your own.</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SIZE_PRESETS.map((p) => (
                      <button key={p.label} type="button" className="rounded-lg bg-mist px-2.5 py-1.5 text-xs font-semibold text-ink/70 hover:bg-zpink-50 hover:text-zpurple" onClick={() => setSizes(p.names.map((name) => ({ name, price: "" })))}>
                        {p.label}
                      </button>
                    ))}
                    <button type="button" className="rounded-lg bg-mist px-2.5 py-1.5 text-xs font-semibold text-ink/70 hover:bg-zpink-50 hover:text-zpurple" onClick={() => setSizes([{ name: "", price: draft.priceText ?? "" }, { name: "", price: "" }])}>
                      <Plus className="inline size-3" /> Custom
                    </button>
                  </div>
                </>
              ) : (
                <div className="mt-2 space-y-2">
                  {draft.sizes.map((s, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <Input className="flex-1" placeholder="Size, e.g. Large" value={s.name} onChange={(e) => setSizes(draft.sizes!.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)))} />
                      <Input className="w-28" type="number" min="0" step="0.01" placeholder="₹ Price" value={s.price} onChange={(e) => setSizes(draft.sizes!.map((x, j) => (j === k ? { ...x, price: e.target.value } : x)))} />
                      <button type="button" aria-label="Remove size" className="rounded-lg p-2 text-ink/35 hover:bg-red-50 hover:text-red-500" onClick={() => setSizes(draft.sizes!.filter((_, j) => j !== k))}>
                        <X className="size-4" />
                      </button>
                    </div>
                  ))}
                  {draft.sizes.length < 12 && (
                    <button type="button" className="text-xs font-semibold text-zpurple hover:underline" onClick={() => setSizes([...draft.sizes!, { name: "", price: "" }])}>
                      <Plus className="inline size-3" /> Add size
                    </button>
                  )}
                </div>
              )}
            </div>

            <Field label="Description"><Textarea value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="What makes it special?" /></Field>
            <ItemExtras draft={draft} setDraft={(d) => setDraft({ ...draft, ...d })} store={store} ingredients={data?.ingredients ?? []} items={items} />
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

      <Modal open={!!imp} onClose={() => importing === null && setImp(null)} title="Import menu">
        {imp && (
          <div className="space-y-4">
            <p className="text-sm text-ink/60">
              <b>{imp.file}</b>: {impNew > 0 && `${impNew} new item${impNew === 1 ? "" : "s"}`}{impNew > 0 && impUpd > 0 && " and "}{impUpd > 0 && `${impUpd} already on your menu (will be updated)`}
              {imp.rows.some((r) => r.variants?.length) && `, ${imp.rows.filter((r) => r.variants?.length).length} with sizes`}.
            </p>
            {imp.errors.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                <p className="mb-1 font-bold">{imp.errors.length} row{imp.errors.length === 1 ? "" : "s"} skipped:</p>
                {imp.errors.map((e) => <p key={e}>{e}</p>)}
              </div>
            )}
            <div className="max-h-64 divide-y divide-ink/5 overflow-y-auto rounded-xl border border-ink/10" data-testid="import-preview">
              {imp.rows.map((r, k) => (
                <div key={k} className="flex items-start justify-between gap-3 p-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {r.is_veg !== null && r.is_veg !== undefined && <span className={cn("mr-1.5 inline-block size-2 rounded-sm", r.is_veg ? "bg-emerald-500" : "bg-red-500")} />}
                      {r.name}
                    </p>
                    <p className="text-xs text-ink/45">
                      {r.category || "No category"}
                      {r.variants?.length ? ` · ${r.variants.map((v) => `${v.name} ₹${v.price}`).join(" · ")}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-zpurple">{r.variants && r.variants.length > 1 ? `from ${inr(r.price)}` : inr(r.price)}</span>
                </div>
              ))}
            </div>
            <button type="button" onClick={downloadSample} className="inline-flex items-center gap-1 text-xs font-semibold text-zpurple hover:underline">
              <Download className="size-3" /> Sample file (shows the format)
            </button>
            <p className="text-xs text-ink/45">Items with the same name in the same category are updated (price, sizes, veg tag, description). Photos and sold-out status are kept. Missing categories are created.</p>
            <Button size="lg" className="w-full" disabled={!imp.rows.length} loading={importing !== null} onClick={runImport}>
              {importing !== null ? `Saving… ${importing}/${imp.rows.length}` : impUpd && !impNew ? `Update ${impUpd} items` : impUpd ? `Add ${impNew} & update ${impUpd}` : `Add ${impNew} items`}
            </Button>
          </div>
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
