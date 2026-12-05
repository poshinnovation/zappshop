"use client";

import { motion } from "framer-motion";
import { LogOut, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { SubscriptionCard } from "@/components/portal/SubscriptionCard";
import { Logo } from "@/components/ui";
import { signOut } from "@/lib/api";
import type { Profile, Store } from "@/lib/types";
import { activePlan } from "@/lib/utils";

/**
 * Shown instead of the dashboard when the store has no active plan
 * (new sign-up, or the plan ended and wasn't renewed).
 */
export function Paywall({ me, store, onChanged }: { me: Profile; store: Store; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const ended = store.plan !== "free" && activePlan(store) === "free";
  return (
    <div className="min-h-screen bg-gradient-to-b from-zpink-50 via-white to-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Logo href="/" />
        <button
          onClick={async () => {
            await signOut();
            router.push("/login");
          }}
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-ink/60 hover:bg-white"
        >
          <LogOut className="size-4" /> Log out
        </button>
      </header>
      <main className="mx-auto grid max-w-5xl gap-8 px-5 pb-16 pt-4 lg:grid-cols-[1fr_420px] lg:items-start">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="lg:pt-10">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-zpurple">{store.name}</p>
          <h1 className="mt-3 font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl" data-testid="paywall-title">
            {ended ? "Renew your plan to continue" : "Choose a plan to get started"}
          </h1>
          <p className="mt-4 max-w-md text-lg text-ink/60">
            {ended
              ? "Your plan has ended, so your dashboard and customer ordering are paused. Everything you set up is safe: renew to carry on where you left off."
              : `Welcome${me.full_name ? `, ${me.full_name.split(" ")[0]}` : ""}! Pick Starter or Pro to open your dashboard, add your menu and print your QR codes.`}
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-ink/70">
            {["QR menu, table ordering & live kitchen screen", "Quick Bill with GST, UPI QR and WhatsApp bills", "Your own store website and designed QR codes", "Monthly, 6-month or yearly plans · UPI AutoPay or card · cancel anytime"].map((x) => (
              <li key={x} className="flex items-center gap-2.5"><span className="grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-white">✓</span>{x}</li>
            ))}
          </ul>
          <p className="mt-6 flex items-center gap-2 text-xs text-ink/45"><ShieldCheck className="size-4 text-emerald-500" /> Secure payments by Razorpay · UPI, cards and net banking</p>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <SubscriptionCard store={store} ownerName={me.full_name} onChanged={onChanged} />
        </motion.div>
      </main>
    </div>
  );
}
