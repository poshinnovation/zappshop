import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sample QR code menu — try scan & order",
  description: "See how a ZappShop digital menu card works: browse a sample café menu, add items to the cart and place a test order, just like your guests will.",
  alternates: { canonical: "/demo" },
};

export default function Layout({ children }: LayoutProps<"/demo">) {
  return children;
}
