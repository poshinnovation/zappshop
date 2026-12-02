"use client";

import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform, type TargetAndTransition } from "framer-motion";
import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { CardEffect, CardSize, CatNav, Corners, Entrance, ImageShape, Item, MenuStyle, StoreDesign } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Look = { menuStyle: MenuStyle; imageShape: ImageShape; cardEffect: CardEffect; entrance: Entrance; corners: Corners; size: CardSize; columns: 1 | 2 | 3; catNav: CatNav };

/** Columns on phones when the owner hasn't picked any. */
export const DEFAULT_COLUMNS: Record<MenuStyle, 1 | 2 | 3> = { classic: 1, grid: 2, showcase: 1, compact: 1, strip: 1 };

/** Design with every menu-look option filled in (old stores keep their current look). */
export function lookOf(d: StoreDesign): Look {
  return {
    menuStyle: d.menuStyle ?? "classic",
    imageShape: d.imageShape ?? "rounded",
    cardEffect: d.cardEffect ?? "lift",
    entrance: d.entrance ?? "fade",
    corners: d.corners ?? "soft",
    size: d.cardSize ?? "md",
    columns: d.columns ?? DEFAULT_COLUMNS[d.menuStyle ?? "classic"],
    catNav: d.catNav ?? "scroll",
  };
}

/** One-tap looks for the design editor. */
export const LOOK_PRESETS: { id: string; name: string; hint: string; look: Look }[] = [
  { id: "classic", name: "Classic", hint: "Photo beside each dish", look: { menuStyle: "classic", imageShape: "rounded", cardEffect: "lift", entrance: "fade", corners: "soft", size: "md", columns: 1, catNav: "scroll" } },
  { id: "quick", name: "Quick list", hint: "Small rows, lots of dishes", look: { menuStyle: "classic", imageShape: "rounded", cardEffect: "none", entrance: "fade", corners: "soft", size: "sm", columns: 1, catNav: "scroll" } },
  { id: "tiles", name: "Mini tiles", hint: "3 small dishes per row", look: { menuStyle: "grid", imageShape: "rounded", cardEffect: "lift", entrance: "pop", corners: "soft", size: "sm", columns: 3, catNav: "scroll" } },
  { id: "strips", name: "Strips", hint: "One-line rows, ~10 per screen", look: { menuStyle: "strip", imageShape: "rounded", cardEffect: "none", entrance: "fade", corners: "soft", size: "sm", columns: 1, catNav: "scroll" } },
  { id: "slides", name: "Category slides", hint: "Swipe to the next category", look: { menuStyle: "classic", imageShape: "rounded", cardEffect: "lift", entrance: "fade", corners: "soft", size: "sm", columns: 1, catNav: "slides" } },
  { id: "rows", name: "Swipe rows", hint: "Each category slides sideways", look: { menuStyle: "grid", imageShape: "rounded", cardEffect: "lift", entrance: "fade", corners: "round", size: "sm", columns: 2, catNav: "rows" } },
  { id: "fold", name: "Folding menu", hint: "Tap a category to open", look: { menuStyle: "strip", imageShape: "rounded", cardEffect: "none", entrance: "fade", corners: "soft", size: "sm", columns: 1, catNav: "accordion" } },
  { id: "plates", name: "3D Plates", hint: "Round dishes pop out", look: { menuStyle: "grid", imageShape: "circle", cardEffect: "tilt", entrance: "flip", corners: "round", size: "md", columns: 2, catNav: "scroll" } },
  { id: "showcase", name: "Showcase", hint: "Big photos, 3D tilt", look: { menuStyle: "showcase", imageShape: "wide", cardEffect: "tilt", entrance: "flip", corners: "round", size: "lg", columns: 1, catNav: "scroll" } },
  { id: "glass", name: "Glass", hint: "Frosted 3D cards", look: { menuStyle: "grid", imageShape: "rounded", cardEffect: "glass", entrance: "pop", corners: "round", size: "md", columns: 2, catNav: "scroll" } },
  { id: "menu", name: "Menu card", hint: "Clean text menu", look: { menuStyle: "compact", imageShape: "circle", cardEffect: "none", entrance: "fade", corners: "sharp", size: "md", columns: 1, catNav: "scroll" } },
];

const RADIUS: Record<Corners, string> = { sharp: "rounded-md", soft: "rounded-2xl", round: "rounded-[28px]" };
const IMG_RADIUS: Record<Corners, string> = { sharp: "rounded-sm", soft: "rounded-xl", round: "rounded-[20px]" };

type Theme = { surface: string; text: string; muted: string; border: string; dark: boolean; bg: string };

const ENTER: Record<Entrance, { initial: TargetAndTransition; show: TargetAndTransition }> = {
  fade: { initial: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } },
  flip: { initial: { opacity: 0, rotateX: 38, y: 40, scale: 0.96 }, show: { opacity: 1, rotateX: 0, y: 0, scale: 1 } },
  pop: { initial: { opacity: 0, scale: 0.82 }, show: { opacity: 1, scale: 1 } },
};

export function MenuItemCard({
  it,
  photo,
  emoji,
  price,
  action,
  look,
  t,
  primary,
  fontClass,
  index,
  root,
  showImages,
  showVeg = true,
  showDesc = true,
  onOpen,
}: {
  it: Item;
  photo: string | null;
  emoji: string;
  price: ReactNode;
  action: ReactNode;
  look: Look;
  t: Theme;
  primary: string;
  fontClass: string;
  index: number;
  root?: RefObject<HTMLDivElement | null>;
  showImages: boolean;
  showVeg?: boolean;
  showDesc?: boolean;
  /** Tap on the card (not its buttons): show the dish details. */
  onOpen?: () => void;
}) {
  const { menuStyle, imageShape, cardEffect, entrance, corners, size, columns } = look;
  // Narrow cards (small size in 2+ columns, or 3 columns): hide descriptions, stack price & button.
  const narrow = columns >= 3 || (size === "sm" && columns >= 2);
  const sm = size === "sm";
  const lg = size === "lg";
  const ref = useRef<HTMLDivElement>(null);

  // 3D tilt: follows the finger / mouse, with a soft light shine.
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [9, -9]), { stiffness: 220, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-11, 11]), { stiffness: 220, damping: 18 });
  const gx = useTransform(mx, [0, 1], ["0%", "100%"]);
  const gy = useTransform(my, [0, 1], ["0%", "100%"]);
  const glare = useMotionTemplate`radial-gradient(circle at ${gx} ${gy}, rgba(255,255,255,.38), transparent 55%)`;
  const tilt = (cardEffect === "tilt" || cardEffect === "glass") && menuStyle !== "strip";
  const move = (e: React.PointerEvent) => {
    if (!tilt || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width);
    my.set((e.clientY - r.top) / r.height);
  };
  const leave = () => {
    mx.set(0.5);
    my.set(0.5);
  };

  // Strips are a plain printed-menu list: no boxes, just a thin line between dishes.
  const plain = menuStyle === "strip";
  const glass = cardEffect === "glass" && !plain;
  const cardStyle: CSSProperties = plain
    ? { background: "transparent", boxShadow: `0 1px 0 ${t.border}` }
    : glass
    ? {
        background: t.dark ? "linear-gradient(140deg, rgba(255,255,255,.12), rgba(255,255,255,.04))" : "linear-gradient(140deg, rgba(255,255,255,.85), rgba(255,255,255,.55))",
        backdropFilter: "blur(14px)",
        boxShadow: `inset 0 1px 0 rgba(255,255,255,${t.dark ? 0.25 : 0.9}), 0 0 0 1px ${t.dark ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.7)"}, 0 18px 40px -18px ${primary}66`,
      }
    : { background: t.surface, boxShadow: `0 0 0 1px ${t.border}, 0 10px 30px -16px ${primary}55` };

  const enter = ENTER[entrance];
  const float = cardEffect === "float" && !plain;
  const plate = imageShape === "circle" && (menuStyle === "grid" || menuStyle === "showcase");

  const img = (cls: string, style?: CSSProperties) =>
    photo ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photo} alt="" loading="lazy" className={cn("object-cover", cls)} style={style} />
    ) : (
      <span
        className={cn("grid place-items-center", cls)}
        style={{ background: `linear-gradient(135deg, ${primary}${t.dark ? "33" : "1f"}, ${primary}${t.dark ? "14" : "0a"}), ${t.surface}`, ...style }}
      >
        <span className={cn("drop-shadow", menuStyle === "showcase" && !sm ? "text-6xl" : sm || narrow ? "text-2xl" : "text-4xl")}>{emoji}</span>
      </span>
    );

  const name = <p className={cn("font-bold leading-tight", fontClass, sm || narrow ? "text-[13px]" : lg ? "text-lg" : "", narrow && "line-clamp-2")}>{showVeg && vegDot(it)}{it.name}</p>;
  const desc = it.description && showDesc && !narrow ? <p className={cn("mt-0.5 text-xs", sm ? "line-clamp-1" : "line-clamp-2")} style={{ color: t.muted }}>{it.description}</p> : null;
  // Price + button: side by side, or stacked when the card is narrow.
  const foot = (cls = "") =>
    narrow ? (
      <div className={cn("mt-auto flex flex-col items-stretch gap-1.5 pt-2", cls)}>
        <div className="text-[13px]">{price}</div>
        <div className="flex justify-center [&>*]:w-full [&>*]:justify-center">{action}</div>
      </div>
    ) : (
      <div className={cn("mt-auto flex items-center justify-between gap-2", sm ? "pt-1.5" : "pt-2", cls)}>{price}{action}</div>
    );

  let body: ReactNode;
  if (menuStyle === "strip") {
    body = (
      <div className="flex items-center gap-2.5 py-1.5">
        {showImages &&
          (photo ? (
            img(cn("size-9 shrink-0", imageShape === "circle" ? "rounded-full" : imageShape === "square" ? "rounded-none" : "rounded-md"))
          ) : (
            <span className="grid size-9 shrink-0 place-items-center text-xl">{emoji}</span>
          ))}
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium leading-snug", fontClass)}>{it.name}</p>
          <div className="text-[12px] leading-tight">{price}</div>
        </div>
        <div className="shrink-0">{action}</div>
      </div>
    );
  } else if (menuStyle === "compact") {
    body = (
      <div className={cn("flex gap-3", sm ? "px-3 py-2" : lg ? "px-4 py-4" : "px-3.5 py-3")}>
        {showImages && imageShape === "circle" && img(cn("shrink-0 rounded-full", sm ? "size-9" : lg ? "size-16" : "size-12"))}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn("font-bold leading-tight", fontClass)}>{showVeg && vegDot(it)}{it.name}</span>
            <span className="mb-1 min-w-3 flex-1 border-b border-dotted opacity-50" style={{ borderColor: t.muted }} />
            <span className="shrink-0 whitespace-nowrap">{price}</span>
          </div>
          <div className="mt-1 flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">{desc}</div>
            <div className="shrink-0">{action}</div>
          </div>
        </div>
      </div>
    );
  } else if (menuStyle === "classic") {
    const box = sm ? "size-14" : lg ? "size-28" : "size-20";
    const wideBox = sm ? "h-14 w-20" : lg ? "h-28 w-40" : "h-20 w-28";
    const shape =
      imageShape === "circle" ? cn(box, "rounded-full") : imageShape === "square" ? cn(box, "rounded-none") : imageShape === "wide" ? cn(wideBox, IMG_RADIUS[corners]) : cn(box, IMG_RADIUS[corners]);
    body = narrow ? (
      <div className="flex h-full flex-col p-2">
        {showImages && img(cn("mx-auto mb-2", imageShape === "circle" ? "size-16 rounded-full" : cn("aspect-square w-full", imageShape === "square" ? "rounded-none" : IMG_RADIUS[corners])))}
        {name}
        {foot()}
      </div>
    ) : (
      <div className={cn("flex", sm ? "gap-2.5 p-2" : lg ? "gap-4 p-4" : "gap-3 p-3")}>
        {showImages && img(cn("shrink-0", shape), tilt ? { transform: "translateZ(30px)" } : undefined)}
        <div className="flex min-w-0 flex-1 flex-col">
          {name}
          {desc}
          {foot()}
        </div>
      </div>
    );
  } else {
    // grid + showcase
    const big = menuStyle === "showcase";
    // 3D plate size: depends on card size and how many columns share the row.
    const plateSize = narrow ? "size-16" : sm ? "size-20" : big ? (lg ? "size-44" : "size-36") : lg ? "size-36" : "size-28";
    const plateLift = narrow ? 22 : sm ? 28 : big && lg ? 48 : 40;
    body = plate ? (
      <div className={cn("flex flex-col items-center text-center", narrow ? "px-2 pb-2" : "px-3 pb-3", showImages ? "pt-0" : "pt-4")}>
        {showImages && (
          <div
            className={cn("relative", plateSize)}
            style={{ marginTop: `-${plateLift}px`, transform: tilt ? "translateZ(50px)" : undefined }}
          >
            <span className="absolute inset-x-3 -bottom-2 h-5 rounded-full blur-md" style={{ background: "rgba(0,0,0,.28)" }} />
            {img("relative size-full rounded-full ring-4", { boxShadow: `0 14px 28px -10px rgba(0,0,0,.45)`, ["--tw-ring-color" as string]: t.dark ? "rgba(255,255,255,.12)" : "#fff" })}
          </div>
        )}
        <div className={cn("w-full", narrow ? "mt-2" : "mt-3")}>{name}{desc}</div>
        {foot("w-full")}
      </div>
    ) : (
      <div className="flex h-full flex-col">
        {showImages && (
          <div className={cn("relative overflow-hidden", imageShape === "square" ? "" : cn(narrow ? "m-1.5 mb-0" : "m-2 mb-0", IMG_RADIUS[corners]))} style={{ transform: tilt ? "translateZ(25px)" : undefined }}>
            {img(cn("w-full", imageShape === "wide" || (big && !sm) ? (lg && big ? "aspect-[4/3]" : "aspect-[16/10]") : sm && !narrow ? "aspect-[4/3]" : "aspect-square", imageShape === "square" && "rounded-none"))}
            {big && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />}
          </div>
        )}
        <div className={cn("flex flex-1 flex-col", narrow ? "p-2" : sm ? "p-2.5" : lg ? "p-4" : "p-3")}>
          {name}
          {desc}
          {foot()}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={enter.initial}
      whileInView={enter.show}
      viewport={{ once: true, root, amount: 0.25 }}
      transition={{ delay: (index % 4) * 0.06, type: "spring", stiffness: 160, damping: 18 }}
      style={{ transformPerspective: 900 }}
      className={cn(plate && (narrow ? "mt-6" : sm ? "mt-8" : "mt-10"))}
    >
      <motion.div
        animate={float ? { y: [0, -6, 0] } : undefined}
        transition={float ? { repeat: Infinity, duration: 3.6 + (index % 3) * 0.5, ease: "easeInOut", delay: (index % 5) * 0.3 } : undefined}
      >
        <motion.div
          ref={ref}
          onPointerMove={move}
          onPointerLeave={leave}
          onPointerUp={leave}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("button, a")) return;
            onOpen?.();
          }}
          whileHover={(cardEffect === "lift" && !plain) || float ? { y: -5, boxShadow: `0 0 0 1px ${t.border}, 0 22px 40px -18px ${primary}88` } : undefined}
          whileTap={cardEffect === "none" || plain ? undefined : { scale: 0.98 }}
          className={cn("relative h-full", onOpen && "cursor-pointer", plain ? "rounded-none" : RADIUS[corners], !it.available && "opacity-50", menuStyle !== "compact" && plate ? "overflow-visible" : "overflow-hidden")}
          style={{ ...cardStyle, rotateX: tilt ? rx : 0, rotateY: tilt ? ry : 0, transformStyle: "preserve-3d", transformPerspective: 900 }}
          data-testid="menu-card"
        >
          {body}
          {tilt && <motion.span aria-hidden className={cn("pointer-events-none absolute inset-0", RADIUS[corners])} style={{ background: glare, mixBlendMode: "soft-light" }} />}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

function vegDot(it: Item) {
  return it.is_veg !== null ? <span className={cn("mr-1.5 inline-block size-2.5 rounded-sm align-middle", it.is_veg ? "bg-emerald-500" : "bg-red-500")} /> : null;
}
