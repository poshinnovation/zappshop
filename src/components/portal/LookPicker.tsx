"use client";

import { Box, Layers, MoveUp, Sparkles, Waves, X } from "lucide-react";
import type { ReactNode } from "react";
import { LOOK_PRESETS, lookOf, type Look } from "@/components/store/MenuItemCard";
import type { CardEffect, CardSize, CatNav, Corners, Entrance, ImageShape, MenuStyle, StoreDesign } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Small selectable tile with a drawing on top and a label below. */
function Opt({ on, onClick, label, children, testid }: { on: boolean; onClick: () => void; label: string; children: ReactNode; testid?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      className={cn("flex flex-col items-center gap-1.5 rounded-xl border p-2 text-[11px] font-semibold transition", on ? "border-zpurple bg-zpink-50 text-zpurple shadow-sm" : "border-ink/10 text-ink/60 hover:border-zpurple/40")}
    >
      <span className="grid h-12 w-full place-items-center">{children}</span>
      {label}
    </button>
  );
}

const bar = "rounded-sm bg-current opacity-25";

const STYLES: { id: MenuStyle; label: string; draw: ReactNode }[] = [
  { id: "classic", label: "Classic", draw: <span className="flex w-12 flex-col gap-1">{[0, 1].map((k) => <span key={k} className="flex gap-1"><span className="size-4 rounded bg-current opacity-50" /><span className="flex flex-1 flex-col gap-0.5 pt-0.5"><span className={cn(bar, "h-1.5")} /><span className={cn(bar, "h-1 w-2/3")} /></span></span>)}</span> },
  { id: "grid", label: "Grid", draw: <span className="grid w-12 grid-cols-2 gap-1">{[0, 1, 2, 3].map((k) => <span key={k} className="h-4 rounded bg-current opacity-40" />)}</span> },
  { id: "showcase", label: "Big photos", draw: <span className="flex w-12 flex-col gap-1"><span className="h-6 rounded bg-current opacity-50" /><span className={cn(bar, "h-1.5 w-2/3")} /></span> },
  { id: "strip", label: "Strips", draw: <span className="flex w-12 flex-col gap-0.5">{[0, 1, 2, 3, 4].map((k) => <span key={k} className="flex items-center gap-0.5"><span className="size-1.5 rounded-sm bg-current opacity-50" /><span className={cn(bar, "h-1 flex-1")} /><span className="h-1.5 w-2 rounded-sm bg-current opacity-60" /></span>)}</span> },
  { id: "compact", label: "Text menu", draw: <span className="flex w-12 flex-col gap-1.5">{[0, 1, 2].map((k) => <span key={k} className="flex items-end gap-1"><span className={cn(bar, "h-1.5 w-5")} /><span className="flex-1 border-b border-dotted border-current opacity-40" /><span className={cn(bar, "h-1.5 w-2")} /></span>)}</span> },
];

const NAVS: { id: CatNav; label: string; draw: ReactNode }[] = [
  { id: "scroll", label: "Scroll all", draw: <span className="flex w-10 flex-col gap-0.5">{[0, 1, 2].map((k) => <span key={k} className="flex flex-col gap-0.5"><span className="h-1 w-5 rounded-sm bg-current opacity-60" /><span className={cn(bar, "h-2")} /></span>)}</span> },
  { id: "slides", label: "Slides", draw: <span className="flex items-center gap-0.5"><span className="h-8 w-1.5 rounded-sm bg-current opacity-20" /><span className="h-10 w-7 rounded bg-current opacity-50" /><span className="h-8 w-1.5 rounded-sm bg-current opacity-20" /></span> },
  { id: "rows", label: "Swipe rows", draw: <span className="flex w-12 flex-col gap-1">{[0, 1].map((k) => <span key={k} className="flex gap-0.5 overflow-hidden">{[0, 1, 2, 3].map((j) => <span key={j} className="h-4 w-4 shrink-0 rounded-sm bg-current opacity-40" />)}</span>)}</span> },
  { id: "accordion", label: "Folding", draw: <span className="flex w-12 flex-col gap-0.5">{[0, 1, 2].map((k) => <span key={k} className="flex items-center justify-between rounded-sm bg-current/10 px-0.5"><span className="h-1 w-6 rounded-sm bg-current opacity-50" /><span className="text-[8px] leading-none opacity-60">{k === 0 ? "▴" : "▾"}</span></span>)}</span> },
];

const SIZES: { id: CardSize; label: string; rows: number; box: number }[] = [
  { id: "sm", label: "Small", rows: 4, box: 6 },
  { id: "md", label: "Medium", rows: 3, box: 9 },
  { id: "lg", label: "Large", rows: 2, box: 14 },
];

const SHAPES: { id: ImageShape; label: string; cls: string }[] = [
  { id: "rounded", label: "Rounded", cls: "size-9 rounded-lg" },
  { id: "square", label: "Square", cls: "size-9 rounded-none" },
  { id: "circle", label: "Circle", cls: "size-9 rounded-full" },
  { id: "wide", label: "Rectangle", cls: "h-8 w-12 rounded-md" },
];

const EFFECTS: { id: CardEffect; label: string; icon: ReactNode }[] = [
  { id: "none", label: "None", icon: <X className="size-5" /> },
  { id: "lift", label: "Lift", icon: <MoveUp className="size-5" /> },
  { id: "tilt", label: "3D tilt", icon: <Box className="size-5" /> },
  { id: "glass", label: "3D glass", icon: <Layers className="size-5" /> },
  { id: "float", label: "Floating", icon: <Waves className="size-5" /> },
];

const ENTRANCES: { id: Entrance; label: string }[] = [
  { id: "fade", label: "Fade up" },
  { id: "flip", label: "3D flip" },
  { id: "pop", label: "Pop" },
];

const CORNERS: { id: Corners; label: string; cls: string }[] = [
  { id: "sharp", label: "Sharp", cls: "rounded-sm" },
  { id: "soft", label: "Soft", cls: "rounded-lg" },
  { id: "round", label: "Round", cls: "rounded-2xl" },
];

export function LookPicker({ design, onChange }: { design: StoreDesign; onChange: (patch: Partial<StoreDesign>) => void }) {
  const look = lookOf(design);
  // Look uses size/columns; the saved design uses cardSize/columns.
  const set = (patch: Partial<Look>) => {
    const { size, ...rest } = patch;
    onChange({ ...rest, ...(size ? { cardSize: size } : {}) });
  };
  const presetOn = (l: Look) => (Object.keys(l) as (keyof Look)[]).every((k) => l[k] === look[k]);

  return (
    <div className="space-y-5" data-testid="look-picker">
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50"><Sparkles className="size-3.5" /> Quick looks</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LOOK_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => set(p.look)}
              data-testid={`look-${p.id}`}
              className={cn("rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5", presetOn(p.look) ? "border-zpurple bg-gradient-to-br from-zpink-50 to-purple-50 shadow-md shadow-zpurple/10" : "border-ink/10 hover:border-zpurple/40")}
            >
              <p className="text-sm font-bold">{p.name}</p>
              <p className="text-[11px] leading-tight text-ink/50">{p.hint}</p>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Menu layout</p>
        <div className="grid grid-cols-5 gap-2">
          {STYLES.map((o) => <Opt key={o.id} on={look.menuStyle === o.id} onClick={() => set({ menuStyle: o.id })} label={o.label} testid={`style-${o.id}`}>{o.draw}</Opt>)}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Category view</p>
        <div className="grid grid-cols-4 gap-2">
          {NAVS.map((o) => <Opt key={o.id} on={look.catNav === o.id} onClick={() => set({ catNav: o.id })} label={o.label} testid={`nav-${o.id}`}>{o.draw}</Opt>)}
        </div>
        <p className="mt-1.5 text-[11px] text-ink/45">
          {look.catNav === "slides" ? "One category at a time. Customers swipe left/right or tap Next." : look.catNav === "rows" ? "Each category is a row that swipes sideways, so the page only scrolls through category names." : look.catNav === "accordion" ? "Categories start closed. Customers tap one to open it." : "All categories one after another. Tapping a category chip shows only that category."}
        </p>
      </div>

      {look.catNav === "slides" && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Dishes per page</p>
          <div className="flex gap-2">
            {([10, 12, 15] as const).map((n) => (
              <button key={n} type="button" onClick={() => onChange({ perPage: n })} data-testid={`perpage-${n}`} className={cn("rounded-xl border px-4 py-2 text-sm font-semibold transition", (design.perPage ?? 12) === n ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")}>
                {n}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-ink/45">Every page has the same number of dishes and the same size. Tip: Strips or Small cards fit 12–15 easily.</p>
        </div>
      )}

      {look.catNav !== "accordion" && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Category list</p>
          <div className="grid grid-cols-3 gap-2">
            {([
              ["chips", "Sideways chips", <span key="c" className="flex w-12 gap-0.5 overflow-hidden">{[0, 1, 2, 3].map((k) => <span key={k} className="h-3 w-4 shrink-0 rounded-full bg-current opacity-40" />)}</span>],
              ["dropdown", "Dropdown", <span key="d" className="flex w-12 items-center justify-between rounded border border-current/40 px-1 py-0.5"><span className="h-1.5 w-6 rounded-sm bg-current opacity-50" /><span className="text-[9px] leading-none">▾</span></span>],
              ["grid", "All names", <span key="g" className="flex w-12 flex-wrap gap-0.5">{[5, 3, 4, 3, 5, 2].map((w, k) => <span key={k} className="h-2 rounded-full bg-current opacity-40" style={{ width: w * 3 }} />)}</span>],
            ] as const).map(([id, label, draw]) => (
              <Opt key={id} on={(design.catPicker ?? "chips") === id} onClick={() => onChange({ catPicker: id })} label={label} testid={`picker-${id}`}>{draw}</Opt>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Card size</p>
          <div className="grid grid-cols-3 gap-2">
            {SIZES.map((o) => (
              <Opt key={o.id} on={look.size === o.id} onClick={() => set({ size: o.id })} label={o.label} testid={`size-${o.id}`}>
                <span className="flex w-12 flex-col gap-0.5">
                  {Array.from({ length: o.rows }).map((_, k) => <span key={k} className="flex items-center gap-1"><span className="rounded-sm bg-current opacity-50" style={{ width: o.box, height: o.box }} /><span className="h-1 flex-1 rounded-sm bg-current opacity-25" /></span>)}
                </span>
              </Opt>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Dishes per row (phone)</p>
          <div className="grid grid-cols-3 gap-2">
            {([1, 2, 3] as const).map((n) => (
              <Opt key={n} on={look.columns === n} onClick={() => onChange({ columns: n })} label={n === 1 ? "1 per row" : `${n} per row`} testid={`cols-${n}`}>
                <span className="grid w-12 gap-0.5" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
                  {Array.from({ length: n * 2 }).map((_, k) => <span key={k} className="h-3 rounded-sm bg-current opacity-40" />)}
                </span>
              </Opt>
            ))}
          </div>
        </div>
      </div>
      {(look.columns === 3 || (look.size === "sm" && look.columns === 2)) && (
        <p className="-mt-3 text-[11px] text-zpurple">Compact cards: descriptions are hidden so more dishes fit on the screen.</p>
      )}

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Photo shape</p>
        <div className="grid grid-cols-4 gap-2">
          {SHAPES.map((o) => <Opt key={o.id} on={look.imageShape === o.id} onClick={() => set({ imageShape: o.id })} label={o.label} testid={`shape-${o.id}`}><span className={cn("bg-gradient-to-br from-zpink to-zpurple", o.cls)} /></Opt>)}
        </div>
        {look.imageShape === "circle" && (look.menuStyle === "grid" || look.menuStyle === "showcase") && (
          <p className="mt-1.5 text-[11px] text-zpurple">Round photos pop out of the card like a 3D plate.</p>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">3D effect</p>
        <div className="grid grid-cols-5 gap-2">
          {EFFECTS.map((o) => <Opt key={o.id} on={look.cardEffect === o.id} onClick={() => set({ cardEffect: o.id })} label={o.label} testid={`effect-${o.id}`}>{o.icon}</Opt>)}
        </div>
        <p className="mt-1.5 text-[11px] text-ink/45">Try it: move your mouse over the cards in the preview.</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Animation</p>
          <div className="grid grid-cols-3 gap-2">
            {ENTRANCES.map((o) => (
              <button key={o.id} type="button" onClick={() => set({ entrance: o.id })} className={cn("rounded-xl border py-2 text-xs font-semibold transition", look.entrance === o.id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Corners</p>
          <div className="grid grid-cols-3 gap-2">
            {CORNERS.map((o) => (
              <button key={o.id} type="button" onClick={() => set({ corners: o.id })} className={cn("flex items-center justify-center gap-1.5 border py-2 text-xs font-semibold transition", o.cls, look.corners === o.id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40")}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Logo shape / size / position controls for the Branding card. */
export function LogoOptions({ design, onChange }: { design: StoreDesign; onChange: (patch: Partial<StoreDesign>) => void }) {
  const shape = design.logoShape ?? "rounded";
  const size = design.logoSize ?? "md";
  const align = design.heroAlign ?? "left";
  const btn = (on: boolean) => cn("rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition", on ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60 hover:border-zpurple/40");
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-3" data-testid="logo-options">
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/45">Logo shape</p>
        <div className="flex gap-1.5">
          {(["rounded", "circle", "square"] as const).map((s) => <button key={s} type="button" className={btn(shape === s)} onClick={() => onChange({ logoShape: s })}>{s === "rounded" ? "Rounded" : s === "circle" ? "Circle" : "Square"}</button>)}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/45">Logo size</p>
        <div className="flex gap-1.5">
          {(["md", "lg", "xl"] as const).map((s) => <button key={s} type="button" className={btn(size === s)} onClick={() => onChange({ logoSize: s })}>{s === "md" ? "M" : s === "lg" ? "L" : "XL"}</button>)}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/45">Header</p>
        <div className="flex gap-1.5">
          {(["left", "center"] as const).map((s) => <button key={s} type="button" className={btn(align === s)} onClick={() => onChange({ heroAlign: s })}>{s === "left" ? "Left" : "Centre"}</button>)}
        </div>
      </div>
    </div>
  );
}
