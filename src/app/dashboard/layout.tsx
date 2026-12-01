import { DashboardGate } from "@/components/portal/DashboardGate";

// The portal waits for the signed-in user before rendering, so navigations into it may block.
export const instant = false;

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <DashboardGate>{children}</DashboardGate>;
}
