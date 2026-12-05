/**
 * Launch offer. Change these three values to run a new offer —
 * the banner, badges, prices and the amount charged at checkout update
 * everywhere, and switch off automatically when `endsAt` passes.
 * The offer is for the first payment of MONTHLY plans only (6-month and yearly
 * plans already have their own discount).
 * (Plain module so both the browser and the payment server can use it.)
 */
import type { PlanId } from "./types";
import { planPrice, type Period } from "./utils";

export const OFFER = {
  percent: 20,
  label: "Launch week offer",
  endsAt: "2026-12-08T23:59:59+05:30", // 8 Dec 2026, 11:59 PM IST
};

export const OFFER_END = new Date(OFFER.endsAt).getTime();

/** Price after the offer discount, rounded to the nearest rupee. */
export function offerPrice(price: number) {
  return Math.round(price * (1 - OFFER.percent / 100));
}

/** What a price costs right now (with the offer if it's still running). */
export function chargeFor(price: number, now = Date.now()) {
  return now < OFFER_END ? offerPrice(price) : price;
}

/** Is the launch offer on for this billing period? (Monthly only.) */
export function offerApplies(period: Period, now = Date.now()) {
  return period === "monthly" && now < OFFER_END;
}

/** First payment for a plan and period (launch offer on monthly plans only). */
export function firstPayment(plan: PlanId, period: Period, now = Date.now()) {
  const p = planPrice(plan, period);
  return offerApplies(period, now) ? offerPrice(p) : p;
}
