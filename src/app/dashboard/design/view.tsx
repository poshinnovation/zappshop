"use client";

import { motion, Reorder } from "framer-motion";
import { Eye, EyeOff, GripVertical, Monitor, Save, Smartphone } from "lucide-react";
import { useState } from "react";
import { ImagePicker } from "@/components/ImagePicker";
import { LogoOptions, LookPicker } from "@/components/portal/LookPicker";
import { useStore } from "@/components/portal/StoreContext";
import { StoreSite, THEME_LIST } from "@/components/store/StoreSite";
import { Button, Card, errMsg, Field, Input, PageHeader, Textarea, toast, Toggle } from "@/components/ui";
import { listCategories, listItems, updateStore } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { FontId, SectionId, StoreDesign } from "@/lib/types";
import { cn } from "@/lib/utils";

const SECTION_LABEL: Record<SectionId, string> = {
  hero: "Hero banner",
  menu: "Menu / products",
  about: "About us",
  gallery: "Gallery",
  hours: "Opening hours",
  contact: "Contact & location",
};

const PALETTES = [
  ["#f472b6", "#9333ea"],
  ["#9333ea", "#f472b6"],
  ["#ec4899", "#f59e0b"],
  ["#1e293b", "#f472b6"],
  ["#10b981", "#0ea5e9"],
  ["#f97316", "#ef4444"],
];

export default function DesignPage() {
  const { store, refreshStore } = useStore();
  const [design, setDesign] = useState<StoreDesign>(store.design);
  const [saving, setSaving] = useState(false);
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  const data = useAsync(async () => {
    const [categories, items] = await Promise.all([listCategories(store.id), listItems(store.id)]);
    return { categories, items };
  }, [store.id]);

  const set = <K extends keyof StoreDesign>(k: K, v: StoreDesign[K]) => setDesign((d) => ({ ...d, [k]: v }));
  const dirty = JSON.stringify(design) !== JSON.stringify(store.design);

  async function save() {
    setSaving(true);
    try {
      await updateStore(store.id, { design });
      await refreshStore();
      toast.success("Design published ✨");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  const previewStore = { ...store, design };

  return (
    <div>
      <PageHeader
        title="Design & website"
        subtitle="Changes show live in the preview. Publish when you’re happy."
        actions={
          <>
            {dirty && <span className="text-xs font-semibold text-amber-600">Unsaved changes</span>}
            <Button onClick={save} loading={saving} disabled={!dirty}><Save className="size-4" /> Publish</Button>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 font-display font-bold">Theme</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {THEME_LIST.map((th) => (
                <motion.button
                  key={th.id}
                  whileHover={{ y: -3 }}
                  onClick={() => setDesign((d) => ({ ...d, theme: th.id, primary: th.swatch[1], accent: th.swatch[2] }))}
                  className={cn("rounded-2xl border-2 p-2 text-left transition", design.theme === th.id ? "border-zpurple shadow-lg shadow-zpurple/15" : "border-transparent bg-mist/60 hover:border-zpurple-soft")}
                >
                  <div className="h-14 overflow-hidden rounded-xl" style={{ background: th.swatch[0] }}>
                    <div className="h-6" style={{ background: `linear-gradient(120deg, ${th.swatch[1]}, ${th.swatch[2]})` }} />
                    <div className="mx-2 mt-2 h-2 w-2/3 rounded-full" style={{ background: th.id === "midnight" ? "#475569" : "#e2e8f0" }} />
                  </div>
                  <p className="mt-2 text-xs font-bold">{th.name}</p>
                </motion.button>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="font-display font-bold">Menu look</h2>
            <p className="mb-4 text-xs text-ink/50">How dishes appear to customers. Pick a quick look, then fine-tune.</p>
            <LookPicker design={design} onChange={(patch) => setDesign((d) => ({ ...d, ...patch }))} />
          </Card>

          <Card>
            <h2 className="mb-3 font-display font-bold">Colours & font</h2>
            <div className="flex flex-wrap gap-2">
              {PALETTES.map(([p, a]) => (
                <button key={p + a} onClick={() => setDesign((d) => ({ ...d, primary: p, accent: a }))} className={cn("size-10 rounded-full ring-2 ring-offset-2 transition hover:scale-110", design.primary === p && design.accent === a ? "ring-zpurple" : "ring-transparent")} style={{ background: `linear-gradient(135deg, ${p} 50%, ${a} 50%)` }} aria-label={`Palette ${p} ${a}`} />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Primary">
                <div className="flex items-center gap-2"><input type="color" value={design.primary} onChange={(e) => set("primary", e.target.value)} className="size-10 cursor-pointer rounded-lg" /><Input value={design.primary} onChange={(e) => set("primary", e.target.value)} /></div>
              </Field>
              <Field label="Accent">
                <div className="flex items-center gap-2"><input type="color" value={design.accent} onChange={(e) => set("accent", e.target.value)} className="size-10 cursor-pointer rounded-lg" /><Input value={design.accent} onChange={(e) => set("accent", e.target.value)} /></div>
              </Field>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {([["sans", "Clean", "font-sans"], ["serif", "Elegant", "font-serif"], ["modern", "Modern", "font-display"]] as [FontId, string, string][]).map(([id, label, cls]) => (
                <button key={id} onClick={() => set("font", id)} className={cn("rounded-xl border py-3 transition", design.font === id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 hover:border-zpurple/40")}>
                  <span className={cn("block text-xl font-bold", cls)}>Aa</span>
                  <span className="text-xs font-semibold">{label}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-5">
              <Toggle checked={design.showImages} onChange={(v) => set("showImages", v)} label="Show photos" />
              <Toggle checked={design.showPrices} onChange={(v) => set("showPrices", v)} label="Show prices" />
              <Toggle checked={design.showVeg !== false} onChange={(v) => set("showVeg", v)} label="Veg / non-veg dot" />
              <Toggle checked={design.showDesc !== false} onChange={(v) => set("showDesc", v)} label="Show descriptions" />
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-display font-bold">Branding</h2>
            <div className="grid grid-cols-[96px_1fr] gap-4">
              <ImagePicker storeId={store.id} value={design.logo} onChange={(v) => set("logo", v)} className="size-24" label="Logo" />
              <ImagePicker storeId={store.id} value={design.coverImage} onChange={(v) => set("coverImage", v)} className="h-24" label="Cover image" />
            </div>
            <LogoOptions design={design} onChange={(patch) => setDesign((d) => ({ ...d, ...patch }))} />
            <div className="mt-4 space-y-3">
              <Field label="Headline"><Input value={design.heroTitle} onChange={(e) => set("heroTitle", e.target.value)} /></Field>
              <Field label="Tagline"><Input value={design.heroSubtitle} onChange={(e) => set("heroSubtitle", e.target.value)} /></Field>
              <Field label="About us"><Textarea value={design.about} onChange={(e) => set("about", e.target.value)} /></Field>
              <Field label="Opening hours"><Input value={design.hours} onChange={(e) => set("hours", e.target.value)} /></Field>
            </div>
          </Card>

          <Card>
            <h2 className="font-display font-bold">Sections</h2>
            <p className="mb-3 text-xs text-ink/50">Drag to reorder. Click the eye to show or hide.</p>
            <Reorder.Group axis="y" values={design.sections} onReorder={(v) => set("sections", v)} className="space-y-2">
              {design.sections.map((s) => (
                <Reorder.Item key={s.id} value={s} className="flex cursor-grab items-center gap-3 rounded-xl border border-ink/5 bg-white px-3 py-2.5 shadow-sm active:cursor-grabbing active:shadow-lg">
                  <GripVertical className="size-4 text-ink/30" />
                  <span className={cn("flex-1 text-sm font-semibold", !s.enabled && "text-ink/35 line-through")}>{SECTION_LABEL[s.id]}</span>
                  <button onClick={() => set("sections", design.sections.map((x) => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)))} className="rounded-lg p-1.5 hover:bg-mist" aria-label="Toggle section">
                    {s.enabled ? <Eye className="size-4 text-zpurple" /> : <EyeOff className="size-4 text-ink/35" />}
                  </button>
                </Reorder.Item>
              ))}
            </Reorder.Group>
          </Card>
        </div>

        <div className="xl:sticky xl:top-24 xl:h-[calc(100vh-8rem)]">
          <div className="mb-3 flex justify-center gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-ink/5 w-fit mx-auto">
            {([["phone", Smartphone], ["desktop", Monitor]] as const).map(([id, Icon]) => (
              <button key={id} onClick={() => setDevice(id)} className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold capitalize", device === id ? "bg-ink text-white" : "text-ink/60")}>
                <Icon className="size-3.5" /> {id}
              </button>
            ))}
          </div>
          <motion.div
            layout
            transition={{ type: "spring", stiffness: 200, damping: 26 }}
            className={cn(
              "relative mx-auto overflow-hidden bg-ink shadow-[0_30px_60px_-20px_rgba(147,51,234,0.45)]",
              device === "phone" ? "h-[680px] max-h-full w-[340px] rounded-[2.8rem] p-3" : "h-[600px] w-full rounded-2xl p-2 pt-7",
            )}
          >
            {device === "desktop" && (
              <div className="absolute left-3 top-2.5 flex gap-1.5">
                <span className="size-2.5 rounded-full bg-red-400" /><span className="size-2.5 rounded-full bg-amber-400" /><span className="size-2.5 rounded-full bg-emerald-400" />
              </div>
            )}
            <div className={cn("relative h-full overflow-hidden bg-white", device === "phone" ? "rounded-[2.2rem]" : "rounded-lg")}>
              {data.data && <StoreSite preview store={previewStore} categories={data.data.categories} items={data.data.items} tableLabel="T1" />}
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
