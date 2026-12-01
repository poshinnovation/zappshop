"use client";

import { useEffect, useState } from "react";

/**
 * Launch offer. Change these three values to run a new offer —
 * the banner, badges and prices update everywhere, and switch off
 * automatically when `endsAt` passes (same deadline for every visitor).
 */
export const OFFER = {
  percent: 20,
  label: "Launch week offer",
  endsAt: "2026-12-08T23:59:59+05:30", // 8 Dec 2026, 11:59 PM IST
};

const END = new Date(OFFER.endsAt).getTime();

/** Price after the offer discount, rounded to the nearest rupee. */
export function offerPrice(price: number) {
  return Math.round(price * (1 - OFFER.percent / 100));
}

export type Countdown = { d: number; h: number; m: number; s: number };

function split(ms: number): Countdown {
  const t = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 };
}

/**
 * Live offer state. Assumes the offer is on for the first paint (the page is
 * pre-rendered), then checks the real clock and ticks every second.
 */
export function useOffer() {
  const [left, setLeft] = useState<Countdown | null>(null);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const tick = () => {
      const ms = END - Date.now();
      setActive(ms > 0);
      setLeft(split(ms));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return { active, left };
}
