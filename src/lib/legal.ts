/**
 * Business details shown on the policy pages (Terms, Privacy, Refunds,
 * Shipping/Delivery, Contact). Razorpay checks these match your KYC details.
 * Change them here and every page updates.
 */
export const BUSINESS = {
  /** Name exactly as on your Razorpay KYC (your name if you're an individual / sole proprietor). */
  legalName: "Sandeep Kaur",
  /** Brand customers see. */
  brand: "ZappShop",
  email: "info@zappshop.com",
  phone: "+91 73408 65887",
  /** WhatsApp number in international format, digits only (used for wa.me chat links). */
  whatsapp: "917340865887",
  address: "House No. 1180, Guru Nanak Colony, Jalandhar Road, Batala, Punjab, India",
  /** City whose courts handle disputes. */
  jurisdiction: "Batala, Punjab",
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
