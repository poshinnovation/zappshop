import type { Metadata } from "next";
import { AdminGate } from "@/components/portal/AdminGate";

export const metadata: Metadata = { title: "Super admin", robots: { index: false, follow: false } };

// The portal waits for the signed-in super admin before rendering, so navigations into it may block.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminGate>{children}</AdminGate>;
}
