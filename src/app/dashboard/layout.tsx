import type { Metadata } from "next";
import { DashboardGate } from "@/components/portal/DashboardGate";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

// The portal waits for the signed-in user before rendering, so navigations into it may block.
export const instant = false;

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <DashboardGate>{children}</DashboardGate>;
}
