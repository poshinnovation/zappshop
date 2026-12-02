/**
 * Launch offer. Change these three values to run a new offer —
 * the banner, badges, prices and the amount charged at checkout update
 * everywhere, and switch off automatically when `endsAt` passes.
 * (Plain module so both the browser and the payment server can use it.)
 */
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

/** What a plan costs right now (with the offer if it's still running). */
export function chargeFor(price: number, now = Date.now()) {
  return now < OFFER_END ? offerPrice(price) : price;
}
