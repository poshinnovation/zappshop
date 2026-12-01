import { AdminGate } from "@/components/portal/AdminGate";

// The portal waits for the signed-in super admin before rendering, so navigations into it may block.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminGate>{children}</AdminGate>;
}
