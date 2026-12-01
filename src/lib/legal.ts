/**
 * Business details shown on the policy pages (Terms, Privacy, Refunds,
 * Shipping/Delivery, Contact). Razorpay checks these match your KYC details.
 * Change them here and every page updates.
 */
export const BUSINESS = {
  /** Name exactly as on your Razorpay KYC (your name if you're an individual / sole proprietor). */
  legalName: "TODO_LEGAL_NAME",
  /** Brand customers see. */
  brand: "ZappShop",
  email: "TODO_EMAIL",
  phone: "TODO_PHONE",
  address: "TODO_ADDRESS",
  /** City whose courts handle disputes. */
  jurisdiction: "TODO_CITY",
  supportHours: "Monday to Saturday, 10:00 AM to 7:00 PM IST",
  /** Shown as "Last updated" on every policy page. */
  updated: "1 December 2026",
};

export const LEGAL_PAGES = [
  { href: "/terms", title: "Terms & Conditions" },
  { href: "/privacy", title: "Privacy Policy" },
  { href: "/refund-policy", title: "Refund & Cancellation" },
  { href: "/shipping-policy", title: "Shipping & Delivery" },
  { href: "/contact", title: "Contact Us" },
] as const;
