/** Site-wide SEO settings. Change the URL here (or via NEXT_PUBLIC_SITE_URL) if the domain changes. */
export const SITE = {
  name: "ZappShop",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://zappshop.com").replace(/\/$/, ""),
  title: "ZappShop — QR Code Menu, Ordering & Billing Software for Restaurants and Shops in India",
  shortTitle: "QR Menu, Ordering & Billing Software",
  description:
    "Create a QR code menu, take table orders, make GST bills in seconds and launch your own store website. One app for restaurants, cafés, hotels, kirana, retail and salons across India.",
  locale: "en_IN",
  twitter: "@zappshop",
  email: "info@zappshop.com",
  phone: "+91-73408-65887",
};

/**
 * Keywords from research into how Indian shop owners search
 * (primary → secondary → long-tail). Google ignores the meta keywords tag,
 * so these mainly guide the page copy, headings and FAQ below.
 */
export const KEYWORDS = [
  // Primary
  "QR code menu",
  "QR menu for restaurant",
  "digital menu card",
  "restaurant billing software",
  "billing software for shop",
  "QR ordering system",
  // Secondary
  "scan and order",
  "contactless menu",
  "table ordering system",
  "restaurant management software India",
  "GST billing software",
  "kirana billing app",
  "hotel room service QR code",
  "online menu card",
  "POS software India",
  "store website builder",
  // Long-tail
  "QR code menu for restaurant India",
  "billing software for small shop",
  "how to make QR code menu for restaurant",
  "digital menu card for cafe",
  "salon billing software",
  "WhatsApp bill for customers",
];
