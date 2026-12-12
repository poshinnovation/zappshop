/**
 * Promo codes (sales team). Plain module: used by the browser and the payment server.
 * A code takes money off the FIRST payment only; renewals are full price.
 */

export type DiscountType = "percent" | "flat";

/** A code the owner has checked (what check_promo returns). */
export type AppliedPromo = { id: string; code: string; discount_type: DiscountType; discount_value: number };

/** Razorpay ignores tiny charges as mandate checks, so a first payment never goes below this (₹). */
export const MIN_FIRST_CHARGE = 50;

/** Codes are 3–20 capital letters or digits. */
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
export const isValidCode = (s: string) => /^[A-Z0-9]{3,20}$/.test(s);

/** First payment after the code (whole rupees, never below MIN_FIRST_CHARGE unless the price itself is lower). */
export function applyPromo(price: number, type: DiscountType, value: number) {
  const off = type === "percent" ? Math.round((price * value) / 100) : Math.round(value);
  return Math.max(Math.min(price, MIN_FIRST_CHARGE), price - Math.max(0, off));
}

/** "20% off" / "₹200 off" */
export function promoLabel(type: DiscountType, value: number) {
  return type === "percent" ? `${value}% off` : `₹${Number(value).toLocaleString("en-IN")} off`;
}

/** Commission label: "20% of first payment" / "₹200 per shop" */
export function commissionLabel(type: DiscountType, value: number) {
  return type === "percent" ? `${value}% of first payment` : `₹${Number(value).toLocaleString("en-IN")} per shop`;
}

/** Where a salesperson's link stores the code until the owner pays. */
export const PROMO_STORAGE_KEY = "zs-promo";
