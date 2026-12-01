"use client";

import { motion } from "framer-motion";
import { Flame } from "lucide-react";
import Link from "next/link";
import { OFFER, type Countdown } from "@/lib/offer";
import { cn } from "@/lib/utils";

const pad = (n: number) => String(n).padStart(2, "0");

/** Compact "6d 23h 59m 12s" timer. */
export function InlineTimer({ left, className }: { left: Countdown | null; className?: string }) {
  if (!left) return <span className={className}>—</span>;
  return (
    <span className={cn("font-mono tabular-nums", className)}>
      {left.d}d {pad(left.h)}h {pad(left.m)}m {pad(left.s)}s
    </span>
  );
}

/** Big boxed countdown used in the pricing section. */
export function BoxTimer({ left }: { left: Countdown | null }) {
  const parts: [string, number | null][] = [
    ["Days", left?.d ?? null],
    ["Hours", left?.h ?? null],
    ["Mins", left?.m ?? null],
    ["Secs", left?.s ?? null],
  ];
  return (
    <div className="flex justify-center gap-2 sm:gap-3">
      {parts.map(([label, v]) => (
        <div key={label} className="neon-border min-w-16 rounded-2xl sm:min-w-20">
          <div className="rounded-2xl bg-night-2 px-3 py-3 text-center">
            <motion.p key={v ?? "x"} initial={{ y: -8, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="font-display text-3xl font-bold tabular-nums text-white sm:text-4xl">
              {v === null ? "--" : pad(v)}
            </motion.p>
            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-zpurple-soft">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Glowing announcement bar pinned to the very top of the site. */
export function OfferBar({ left }: { left: Countdown | null }) {
  return (
    <motion.div initial={{ y: -40 }} animate={{ y: 0 }} transition={{ duration: 0.6 }} className="fixed inset-x-0 top-0 z-50 h-10 overflow-hidden bg-gradient-to-r from-zpurple-deep via-zpurple to-zpurple-deep">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.18)_50%,transparent_70%)] bg-[length:200%_100%] [animation:shimmer_3s_linear_infinite]" />
      <Link href="#pricing" className="relative flex h-full items-center justify-center gap-2 px-3 text-xs font-semibold text-white sm:gap-3 sm:text-sm">
        <Flame className="size-4 shrink-0 fill-zpink text-zpink drop-shadow-[0_0_6px_#f472b6]" />
        <span className="hidden sm:inline">{OFFER.label}:</span>
        <b className="neon-pink font-extrabold">{OFFER.percent}% OFF</b>
        <span>all paid plans · ends in</span>
        <InlineTimer left={left} className="font-bold" />
        <span className="hidden rounded-full bg-white/15 px-2.5 py-0.5 md:inline">Claim now →</span>
      </Link>
    </motion.div>
  );
}
