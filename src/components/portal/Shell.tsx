"use client";

import { AnimatePresence, motion } from "framer-motion";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/ui";
import { signOut } from "@/lib/api";
import { IS_DEMO } from "@/lib/config";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };

export function Shell({
  nav,
  me,
  badge,
  topRight,
  banner,
  dark,
  children,
}: {
  nav: NavItem[];
  me: Profile;
  badge: string;
  topRight?: ReactNode;
  banner?: ReactNode;
  dark?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const sidebar = (
    <div className={cn("flex h-full flex-col p-4", dark ? "bg-ink text-white" : "bg-white")}>
      <div className="flex items-center justify-between px-2 py-2">
        <Logo light={dark} href={nav[0].href} />
        <button className="rounded-lg p-1.5 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="size-5" />
        </button>
      </div>
      <span className={cn("mx-2 mt-2 w-fit rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider", dark ? "bg-white/10 text-zpink-soft" : "bg-zpink-50 text-zpurple")}>
        {badge}
      </span>
      <nav className="mt-6 flex-1 space-y-1">
        {nav.map((n) => {
          const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              className={cn(
                "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                active ? (dark ? "text-white" : "text-white") : dark ? "text-white/60 hover:bg-white/5 hover:text-white" : "text-ink/60 hover:bg-mist hover:text-ink",
              )}
            >
              {active && <motion.span layoutId={`nav-${badge}`} className="absolute inset-0 rounded-xl bg-brand shadow-lg shadow-zpurple/30" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <n.icon className="relative size-[18px]" />
              <span className="relative">{n.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className={cn("rounded-2xl p-3", dark ? "bg-white/5" : "bg-mist")}>
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-brand text-sm font-bold text-white">{(me.full_name || me.email)[0]?.toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{me.full_name || "Account"}</p>
            <p className={cn("truncate text-xs", dark ? "text-white/50" : "text-ink/50")}>{me.email}</p>
          </div>
          <button
            title="Log out"
            onClick={async () => {
              await signOut();
              router.push("/login");
            }}
            className={cn("rounded-lg p-2 transition", dark ? "hover:bg-white/10" : "hover:bg-white")}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-mist/60">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-ink/5 lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", stiffness: 300, damping: 30 }} className="absolute inset-y-0 left-0 w-64 shadow-2xl">
              {sidebar}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="lg:pl-64">
        {banner}
        {IS_DEMO && (
          <div className="no-print bg-ink px-4 py-1.5 text-center text-xs font-medium text-white/80">
            Demo mode: data is saved in this browser only. Add your Supabase keys in <code className="text-zpink-soft">.env.local</code> to go live.
          </div>
        )}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-ink/5 bg-white/80 px-4 backdrop-blur-lg sm:px-8">
          <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <div className="flex flex-1 items-center justify-end gap-2">{topRight}</div>
        </header>
        <motion.main key={pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mx-auto max-w-7xl p-4 sm:p-8">
          {children}
        </motion.main>
      </div>
    </div>
  );
}
