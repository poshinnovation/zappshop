"use client";

import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform, type TargetAndTransition } from "framer-motion";
import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { CardEffect, Corners, Entrance, ImageShape, Item, MenuStyle, StoreDesign } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Look = { menuStyle: MenuStyle; imageShape: ImageShape; cardEffect: CardEffect; entrance: Entrance; corners: Corners };

/** Design with every menu-look option filled in (old stores keep their current look). */
export function lookOf(d: StoreDesign): Look {
  return {
    menuStyle: d.menuStyle ?? "classic",
    imageShape: d.imageShape ?? "rounded",
    cardEffect: d.cardEffect ?? "lift",
    entrance: d.entrance ?? "fade",
    corners: d.corners ?? "soft",
  };
}

/** One-tap looks for the design editor. */
export const LOOK_PRESETS: { id: string; name: string; hint: string; look: Look }[] = [
  { id: "classic", name: "Classic", hint: "Photo beside each dish", look: { menuStyle: "classic", imageShape: "rounded", cardEffect: "lift", entrance: "fade", corners: "soft" } },
  { id: "plates", name: "3D Plates", hint: "Round dishes pop out", look: { menuStyle: "grid", imageShape: "circle", cardEffect: "tilt", entrance: "flip", corners: "round" } },
  { id: "showcase", name: "Showcase", hint: "Big photos, 3D tilt", look: { menuStyle: "showcase", imageShape: "wide", cardEffect: "tilt", entrance: "flip", corners: "round" } },
  { id: "glass", name: "Glass", hint: "Frosted 3D cards", look: { menuStyle: "grid", imageShape: "rounded", cardEffect: "glass", entrance: "pop", corners: "round" } },
  { id: "menu", name: "Menu card", hint: "Clean text menu", look: { menuStyle: "compact", imageShape: "circle", cardEffect: "none", entrance: "fade", corners: "sharp" } },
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
}) {
  const { menuStyle, imageShape, cardEffect, entrance, corners } = look;
  const ref = useRef<HTMLDivElement>(null);

  // 3D tilt: follows the finger / mouse, with a soft light shine.
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [9, -9]), { stiffness: 220, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-11, 11]), { stiffness: 220, damping: 18 });
  const gx = useTransform(mx, [0, 1], ["0%", "100%"]);
  const gy = useTransform(my, [0, 1], ["0%", "100%"]);
  const glare = useMotionTemplate`radial-gradient(circle at ${gx} ${gy}, rgba(255,255,255,.38), transparent 55%)`;
  const tilt = cardEffect === "tilt" || cardEffect === "glass";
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

  const glass = cardEffect === "glass";
  const cardStyle: CSSProperties = glass
    ? {
        background: t.dark ? "linear-gradient(140deg, rgba(255,255,255,.12), rgba(255,255,255,.04))" : "linear-gradient(140deg, rgba(255,255,255,.85), rgba(255,255,255,.55))",
        backdropFilter: "blur(14px)",
        boxShadow: `inset 0 1px 0 rgba(255,255,255,${t.dark ? 0.25 : 0.9}), 0 0 0 1px ${t.dark ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.7)"}, 0 18px 40px -18px ${primary}66`,
      }
    : { background: t.surface, boxShadow: `0 0 0 1px ${t.border}, 0 10px 30px -16px ${primary}55` };

  const enter = ENTER[entrance];
  const float = cardEffect === "float";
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
        <span className={menuStyle === "showcase" ? "text-6xl drop-shadow-lg" : "text-4xl drop-shadow"}>{emoji}</span>
      </span>
    );

  const name = <p className={cn("font-bold leading-tight", fontClass)}>{veg(it)}{it.name}</p>;
  const desc = it.description ? <p className="mt-0.5 line-clamp-2 text-xs" style={{ color: t.muted }}>{it.description}</p> : null;

  let body: ReactNode;
  if (menuStyle === "compact") {
    body = (
      <div className="flex gap-3 px-3.5 py-3">
        {showImages && imageShape === "circle" && img("size-12 shrink-0 rounded-full")}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn("font-bold leading-tight", fontClass)}>{veg(it)}{it.name}</span>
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
    const shape =
      imageShape === "circle" ? "size-20 rounded-full" : imageShape === "square" ? "size-20 rounded-none" : imageShape === "wide" ? cn("h-20 w-28", IMG_RADIUS[corners]) : cn("size-20", IMG_RADIUS[corners]);
    body = (
      <div className="flex gap-3 p-3">
        {showImages && img(cn("shrink-0", shape), tilt ? { transform: "translateZ(30px)" } : undefined)}
        <div className="flex min-w-0 flex-1 flex-col">
          {name}
          {desc}
          <div className="mt-auto flex items-center justify-between pt-2">{price}{action}</div>
        </div>
      </div>
    );
  } else {
    // grid + showcase
    const big = menuStyle === "showcase";
    body = plate ? (
      <div className={cn("flex flex-col items-center px-3 pb-3 text-center", showImages ? (big ? "pt-0" : "pt-0") : "pt-4")}>
        {showImages && (
          <div className={cn("relative -mt-10", big ? "size-40" : "size-28")} style={{ transform: tilt ? "translateZ(50px)" : undefined }}>
            <span className="absolute inset-x-3 -bottom-2 h-5 rounded-full blur-md" style={{ background: "rgba(0,0,0,.28)" }} />
            {img("relative size-full rounded-full ring-4", { boxShadow: `0 14px 28px -10px rgba(0,0,0,.45)`, ["--tw-ring-color" as string]: t.dark ? "rgba(255,255,255,.12)" : "#fff" })}
          </div>
        )}
        <div className="mt-3 w-full">{name}{desc}</div>
        <div className="mt-3 flex w-full items-center justify-between">{price}{action}</div>
      </div>
    ) : (
      <div className="flex h-full flex-col">
        {showImages && (
          <div className={cn("relative overflow-hidden", imageShape === "square" ? "" : cn("m-2 mb-0", IMG_RADIUS[corners]))} style={{ transform: tilt ? "translateZ(25px)" : undefined }}>
            {img(cn("w-full", imageShape === "wide" || big ? "aspect-[16/10]" : "aspect-square", imageShape === "square" && "rounded-none"))}
            {big && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />}
          </div>
        )}
        <div className="flex flex-1 flex-col p-3">
          {name}
          {desc}
          <div className="mt-auto flex items-center justify-between pt-3">{price}{action}</div>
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
      className={cn(plate && "mt-10")}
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
          whileHover={cardEffect === "lift" || float ? { y: -5, boxShadow: `0 0 0 1px ${t.border}, 0 22px 40px -18px ${primary}88` } : undefined}
          whileTap={cardEffect === "none" ? undefined : { scale: 0.98 }}
          className={cn("relative h-full", RADIUS[corners], !it.available && "opacity-50", menuStyle !== "compact" && plate ? "overflow-visible" : "overflow-hidden")}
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

function veg(it: Item) {
  return it.is_veg !== null ? <span className={cn("mr-1.5 inline-block size-2.5 rounded-sm align-middle", it.is_veg ? "bg-emerald-500" : "bg-red-500")} /> : null;
}
