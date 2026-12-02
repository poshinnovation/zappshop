"use client";

import { motion } from "framer-motion";
import { Download, ExternalLink, Palette, Pencil, Plus, Printer, QrCode, Save, Store as StoreIcon, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { storeUrl } from "@/components/QR";
import { Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, toast, Toggle } from "@/components/ui";
import { deleteTable, listTables, saveTable, updateStore } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { qrCardDataUrl, qrDesignOf } from "@/lib/qr-art";
import type { DiningTable, QrDesign } from "@/lib/types";
import { activePlan, cn, PLANS, spotFor } from "@/lib/utils";

const TEMPLATES: { id: QrDesign["template"]; name: string; swatch: (p: string, a: string) => string }[] = [
  { id: "classic", name: "Classic", swatch: (p) => `linear-gradient(180deg, ${p} 0 32%, #fff 32%)` },
  { id: "bold", name: "Bold", swatch: (p, a) => `linear-gradient(135deg, ${p}, ${a})` },
  { id: "minimal", name: "Minimal", swatch: () => "#ffffff" },
  { id: "dark", name: "Dark neon", swatch: () => "#0f172a" },
];

export default function QrPage() {
  const { store, refreshStore } = useStore();
  const { data, reload } = useAsync(() => listTables(store.id), [store.id]);
  const [label, setLabel] = useState("");
  const [qd, setQd] = useState<QrDesign>(() => qrDesignOf(store.design.qr));
  const [savingDesign, setSavingDesign] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [rename, setRename] = useState<{ table: DiningTable; value: string } | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const tables = useMemo(() => data ?? [], [data]);
  const limit = PLANS[activePlan(store)].tables;
  const spot = spotFor(store.business_type);
  const noun = spot.noun;
  const dirty = JSON.stringify(qd) !== JSON.stringify(qrDesignOf(store.design.qr));
  const set = <K extends keyof QrDesign>(k: K, v: QrDesign[K]) => setQd((d) => ({ ...d, [k]: v }));

  const card = (t: DiningTable | null) => ({
    url: storeUrl(store.slug, t?.label),
    storeName: store.name,
    label: t ? `${spot.Noun} ${t.label}` : null,
    logo: store.design.logo,
    primary: store.design.primary,
    accent: store.design.accent,
    design: qd,
  });

  // Live previews (small) for the main QR + every table. Re-drawn when the design changes.
  useEffect(() => {
    let off = false;
    const id = setTimeout(async () => {
      const out: Record<string, string> = {};
      out.main = await qrCardDataUrl(card(null), 0.36);
      for (const t of tables) out[t.id] = await qrCardDataUrl(card(t), 0.36);
      if (!off) setPreviews(out);
    }, 150);
    return () => {
      off = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qd, tables, store.name, store.slug, store.design.logo, store.design.primary, store.design.accent]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const l = label.trim() || `${spot.prefix}${tables.length + 1}`;
    if (tables.length >= limit) return toast.error(`Your ${PLANS[activePlan(store)].name} plan allows ${limit} QR codes. Upgrade for more.`);
    if (tables.some((t) => t.label.toLowerCase() === l.toLowerCase())) return toast.error("That label already exists");
    try {
      await saveTable({ store_id: store.id, label: l });
      setLabel("");
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function saveRename() {
    if (!rename) return;
    const v = rename.value.trim();
    if (!v) return toast.error("Enter a name");
    if (tables.some((t) => t.id !== rename.table.id && t.label.toLowerCase() === v.toLowerCase())) return toast.error("That name already exists");
    try {
      await saveTable({ ...rename.table, label: v });
      toast.success(`Renamed to ${v}. Download or print its new QR.`);
      setRename(null);
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function saveDesign() {
    setSavingDesign(true);
    try {
      await updateStore(store.id, { design: { ...store.design, qr: qd } });
      await refreshStore();
      toast.success("QR design saved");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSavingDesign(false);
    }
  }

  async function download(t: DiningTable | null) {
    const a = document.createElement("a");
    a.href = await qrCardDataUrl(card(t));
    a.download = `${store.slug}-${t ? t.label : "main"}-qr.png`;
    a.click();
  }

  async function printAll() {
    const w = window.open("", "_blank");
    if (!w) return toast.error("Allow pop-ups to print");
    w.document.write("<p style='font-family:sans-serif'>Preparing QR cards…</p>");
    const imgs = await Promise.all([null, ...tables].map((t) => qrCardDataUrl(card(t), 0.6)));
    w.document.open();
    w.document.write(`<!doctype html><html><head><title>${store.name.replace(/</g, "&lt;")} QR codes</title><style>
      @page{size:A4;margin:10mm} body{margin:0;display:grid;grid-template-columns:repeat(2,1fr);gap:8mm}
      img{width:100%;page-break-inside:avoid;border-radius:6px}
    </style></head><body>${imgs.map((src) => `<img src="${src}"/>`).join("")}<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
    w.document.close();
  }

  const tile = (key: string, t: DiningTable | null, i: number) => (
    <motion.div key={key} initial={{ opacity: 0, y: 20, rotateX: -15 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: i * 0.04 }} style={{ transformPerspective: 800 }}>
      <Card className="group overflow-hidden p-0 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-zpurple/15">
        <div className="bg-mist/60 p-3">
          {previews[key] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previews[key]} alt={t ? `QR for ${t.label}` : "Main QR"} className="mx-auto aspect-[5/7] w-full max-w-[220px] rounded-xl shadow-md" data-testid="qr-card" />
          ) : (
            <div className="mx-auto aspect-[5/7] w-full max-w-[220px] animate-pulse rounded-xl bg-white" />
          )}
        </div>
        <div className="flex items-center justify-between px-3 pt-2">
          <p className="truncate text-sm font-bold">{t ? `${spot.Noun} ${t.label}` : "Main QR"}</p>
          {!t && <span className="rounded-full bg-zpink-50 px-2 py-0.5 text-[10px] font-bold text-zpurple">Takeaway / counter</span>}
        </div>
        <div className="mt-2 flex border-t border-ink/5 text-xs font-semibold">
          <button onClick={() => download(t)} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 text-zpurple hover:bg-zpink-50"><Download className="size-3.5" /> PNG</button>
          <a href={storeUrl(store.slug, t?.label)} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center gap-1.5 border-l border-ink/5 py-2.5 text-ink/60 hover:bg-mist"><ExternalLink className="size-3.5" /> Open</a>
          {t && (
            <>
              <button onClick={() => setRename({ table: t, value: t.label })} className="flex flex-1 items-center justify-center gap-1.5 border-l border-ink/5 py-2.5 text-ink/60 hover:bg-mist" aria-label={`Rename ${t.label}`} data-testid="rename-table">
                <Pencil className="size-3.5" />
              </button>
              <button
                onClick={async () => {
                  if (!confirm(`Delete ${t.label}? Its printed QR will stop showing the ${noun}.`)) return;
                  await deleteTable(t.id);
                  reload();
                }}
                className="flex flex-1 items-center justify-center border-l border-ink/5 py-2.5 text-red-500 hover:bg-red-50"
                aria-label={`Delete ${t.label}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </>
          )}
        </div>
      </Card>
    </motion.div>
  );

  const seg = (on: boolean) => cn("rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition", on ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40");
  const previewKey = tables[0]?.id ?? "main";

  return (
    <div>
      <PageHeader
        title="QR codes"
        subtitle={`One QR per ${noun}. Guests scan it to open your menu with the ${noun} already filled in.`}
        actions={
          <>
            <Button variant="outline" onClick={() => setDesignOpen((v) => !v)} data-testid="design-qr"><Palette className="size-4" /> {designOpen ? "Hide designer" : "Design QR"}</Button>
            <Button variant="dark" onClick={printAll}><Printer className="size-4" /> Print all</Button>
          </>
        }
      />

      {designOpen && (
        <Card className="mb-6">
          <div className="grid gap-6 lg:grid-cols-[1fr_260px]" data-testid="qr-designer">
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Card style</p>
                <div className="grid grid-cols-4 gap-2">
                  {TEMPLATES.map((o) => (
                    <button key={o.id} type="button" onClick={() => set("template", o.id)} className={cn("rounded-xl border p-2 text-xs font-semibold transition", qd.template === o.id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")} data-testid={`qr-template-${o.id}`}>
                      <span className="mx-auto mb-1.5 block h-12 w-9 rounded-md ring-1 ring-ink/10" style={{ background: o.swatch(store.design.primary, store.design.accent) }} />
                      {o.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">QR pattern</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(["square", "rounded", "dots"] as const).map((v) => <button key={v} type="button" className={seg(qd.dots === v)} onClick={() => set("dots", v)} data-testid={`qr-dots-${v}`}>{v === "square" ? "Square" : v === "rounded" ? "Rounded" : "Dots"}</button>)}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Corners</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(["square", "rounded", "circle"] as const).map((v) => <button key={v} type="button" className={seg(qd.eyes === v)} onClick={() => set("eyes", v)} data-testid={`qr-eyes-${v}`}>{v === "square" ? "Square" : v === "rounded" ? "Rounded" : "Circle"}</button>)}
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">QR colour</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={seg(qd.colorMode === "brand")} onClick={() => set("colorMode", "brand")}>
                    <span className="mr-1.5 inline-block size-3 rounded-full align-middle" style={{ background: `linear-gradient(135deg, ${store.design.primary}, ${store.design.accent})` }} />
                    Brand gradient
                  </button>
                  <button type="button" className={seg(qd.colorMode === "custom")} onClick={() => set("colorMode", "custom")}>Custom</button>
                  {qd.colorMode === "custom" && (
                    <>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">QR <input type="color" value={qd.fg} onChange={(e) => set("fg", e.target.value)} className="size-8 cursor-pointer rounded" /></label>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">Background <input type="color" value={qd.bg} onChange={(e) => set("bg", e.target.value)} className="size-8 cursor-pointer rounded" /></label>
                    </>
                  )}
                </div>
                {qd.colorMode === "custom" && <p className="mt-1.5 text-[11px] text-ink/45">Keep the QR dark on a light background so every phone can scan it.</p>}
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <Toggle checked={qd.showHeader} onChange={(v) => set("showHeader", v)} label="Logo & name on top" />
                <Toggle checked={qd.logoCenter} onChange={(v) => set("logoCenter", v)} label="Logo in middle of QR" />
                <Toggle checked={qd.showLabel} onChange={(v) => set("showLabel", v)} label={`Show ${noun} name`} />
              </div>
              {!store.design.logo && (qd.showHeader || qd.logoCenter) && (
                <p className="-mt-2 text-[11px] text-ink/45">No logo yet: your first letter is shown on top. Add a logo in Design &amp; website.</p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Text above QR"><Input value={qd.headline} maxLength={60} onChange={(e) => set("headline", e.target.value)} placeholder="Scan to see the menu & order" /></Field>
                <Field label="Text at the bottom"><Input value={qd.footer} maxLength={70} onChange={(e) => set("footer", e.target.value)} placeholder="e.g. Free Wi-Fi: CityFood123 · @cityfood" /></Field>
              </div>

              <div className="flex items-center gap-3">
                <Button onClick={saveDesign} loading={savingDesign} disabled={!dirty} data-testid="save-qr-design"><Save className="size-4" /> Save design</Button>
                {dirty && <span className="text-xs font-semibold text-amber-600">Unsaved changes. Previews already show them.</span>}
              </div>
            </div>
            <div className="hidden lg:block">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Preview</p>
              {previews[previewKey] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previews[previewKey]} alt="QR preview" className="w-full rounded-2xl shadow-xl shadow-zpurple/20" data-testid="qr-preview" />
              )}
            </div>
          </div>
        </Card>
      )}

      <Card className="mb-6">
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <Input className="max-w-xs" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={`${spot.Noun} name, e.g. ${spot.example} or Rooftop 1`} />
          <Button type="submit"><Plus className="size-4" /> Add {noun}</Button>
          <span className="ml-auto text-sm text-ink/50">{tables.length} / {limit === Infinity ? "∞" : limit} used</span>
        </form>
      </Card>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {tile("main", null, 0)}
        {tables.map((t, i) => tile(t.id, t, i + 1))}
      </div>
      {tables.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<QrCode className="size-6" />} title={`No ${noun}s yet`} text={`Add your first ${noun} to get its own QR. The main QR above works for takeaway and the counter.`} />
        </div>
      )}

      <Modal open={!!rename} onClose={() => setRename(null)} title={`Rename ${noun}`}>
        {rename && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveRename(); }}>
            <Field label={`${spot.Noun} name`}><Input autoFocus value={rename.value} maxLength={20} onChange={(e) => setRename({ ...rename, value: e.target.value })} /></Field>
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              <StoreIcon className="mr-1 inline size-3.5" /> The QR changes with the name. Print the new QR for this {noun}; the old printed one will open the menu without a {noun} name.
            </p>
            <Button type="submit" className="w-full">Save name</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
