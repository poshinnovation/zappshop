import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to your ZappShop dashboard to manage your menu, orders, bills and store website.",
  alternates: { canonical: "/login" },
  robots: { index: false, follow: true },
};

export default function Layout({ children }: LayoutProps<"/login">) {
  return children;
}
