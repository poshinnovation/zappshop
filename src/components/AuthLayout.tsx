"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-night lg:block">
        <div className="absolute -left-20 top-10 size-96 rounded-full bg-zpurple/50 blur-3xl" />
        <div className="absolute -bottom-20 right-0 size-[28rem] rounded-full bg-zpurple-deep/50 blur-3xl" />
        <div className="grid-bg absolute inset-0 opacity-30" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Logo light />
          <div className="[perspective:1000px]">
            {["New order · T2 · ₹130", "Bill #1042 paid via UPI", "QR scanned at T5"].map((t, i) => (
              <motion.div
                key={t}
                initial={{ opacity: 0, x: -40, rotateY: -25 }}
                animate={{ opacity: 1, x: i * 28, rotateY: -12 }}
                transition={{ delay: 0.2 + i * 0.15, type: "spring", stiffness: 90 }}
                className="glass mb-4 w-80 rounded-2xl px-5 py-4 text-sm font-semibold text-ink shadow-2xl"
              >
                <span className="mr-2 neon-dot inline-block size-2 rounded-full" />
                {t}
              </motion.div>
            ))}
            <h2 className="mt-10 max-w-md font-display text-4xl font-bold leading-tight text-white">
              Menus, orders and bills — <span className="text-gradient-light">all in one zap.</span>
            </h2>
          </div>
          <p className="text-sm text-white/40">© ZappShop</p>
        </div>
      </div>
      <div className="flex items-center justify-center bg-gradient-to-b from-zpink-50 to-white px-6 py-12">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">{title}</h1>
          <p className="mt-2 text-ink/55">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </motion.div>
      </div>
    </main>
  );
}
