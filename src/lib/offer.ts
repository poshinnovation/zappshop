"use client";

import { useEffect, useState } from "react";

import { OFFER_END as END } from "./offer-config";

// The offer itself is set in offer-config.ts.
export { OFFER, offerPrice, chargeFor, offerApplies, firstPayment } from "./offer-config";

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
