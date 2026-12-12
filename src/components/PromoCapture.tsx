"use client";

import { useEffect } from "react";
import { isValidCode, normalizeCode, PROMO_STORAGE_KEY } from "@/lib/promo";

/**
 * Salesperson links like zappshop.com/?promo=RAHUL10 or /signup?promo=RAHUL10:
 * remember the code on this device so it's filled in when the owner picks a plan.
 */
export function PromoCapture() {
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("promo");
    if (!raw) return;
    const code = normalizeCode(raw);
    if (isValidCode(code)) localStorage.setItem(PROMO_STORAGE_KEY, code);
  }, []);
  return null;
}
