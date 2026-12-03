import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Kitchen screen",
  robots: { index: false, follow: false },
  manifest: "/kitchen/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Kitchen", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0b0716",
  viewportFit: "cover",
};

export default function Layout({ children }: LayoutProps<"/kitchen">) {
  return children;
}
