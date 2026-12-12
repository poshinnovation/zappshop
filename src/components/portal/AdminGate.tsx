"use client";

import { CreditCard, LayoutDashboard, Store, Tag, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Shell, type NavItem } from "@/components/portal/Shell";
import { Spinner } from "@/components/ui";
import { getSession } from "@/lib/api";
import type { Profile } from "@/lib/types";

const NAV: NavItem[] = [
  { href: "/admin", label: "Platform overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/stores", label: "Stores", icon: Store },
  { href: "/admin/users", label: "Users & logins", icon: Users },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: CreditCard },
  { href: "/admin/promos", label: "Promo codes & sales", icon: Tag },
];

export function AdminGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);

  useEffect(() => {
    getSession().then((p) => {
      if (!p) return router.replace("/login");
      if (p.role !== "super_admin") return router.replace("/dashboard");
      setMe(p);
    });
  }, [router]);

  if (!me) return <Spinner className="min-h-screen" />;
  return (
    <Shell nav={NAV} me={me} badge="Super admin" dark>
      {children}
    </Shell>
  );
}
