"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, X, XCircle, Zap } from "lucide-react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { forwardRef, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { create } from "zustand";
import { cn } from "@/lib/utils";

/* ---------------- Logo ---------------- */

export function Logo({ className, light = false, href = "/" }: { className?: string; light?: boolean; href?: string }) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight", className)}>
      <span className="relative grid size-9 place-items-center rounded-xl bg-brand shadow-lg shadow-zpurple/30 transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-105">
        <Zap className="size-5 fill-white text-white" />
      </span>
      <span className={light ? "text-white" : "text-ink"}>
        Zapp<span className="text-gradient">Shop</span>
      </span>
    </Link>
  );
}

/* ---------------- Button ---------------- */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "dark" | "outline";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white shadow-lg shadow-zpurple/25 hover:shadow-xl hover:shadow-zpurple/30 hover:brightness-110",
  secondary: "bg-zpink-50 text-zpurple hover:bg-zpurple-soft/40",
  ghost: "text-ink/70 hover:bg-mist hover:text-ink",
  danger: "bg-red-50 text-red-600 hover:bg-red-100",
  dark: "bg-ink text-white hover:bg-ink/90",
  outline: "border border-ink/10 bg-white text-ink hover:border-zpurple/40 hover:text-zpurple",
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }
>(function Button({ className, variant = "primary", size = "md", loading, children, disabled, ...props }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-sm",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-base",
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
});

/* ---------------- Inputs ---------------- */

const fieldBase =
  "w-full rounded-xl border border-ink/10 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/35 focus:border-zpurple/60 focus:ring-4 focus:ring-zpurple-soft/40";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(fieldBase, "h-10", className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, "min-h-20 py-2.5", className)} {...p} />;
});

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldBase, "h-10 cursor-pointer", className)} {...p}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-semibold uppercase tracking-wide text-ink/60">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink/45">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="inline-flex items-center gap-2.5 text-sm text-ink/80">
      <span className={cn("relative h-6 w-11 rounded-full transition-colors", checked ? "bg-brand" : "bg-ink/15")}>
        <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 32 }} className={cn("absolute top-1 size-4 rounded-full bg-white shadow", checked ? "right-1" : "left-1")} />
      </span>
      {label}
    </button>
  );
}

/* ---------------- Surfaces ---------------- */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(30,41,59,0.04),0_8px_24px_-12px_rgba(147,51,234,0.12)]", className)}>{children}</div>;
}

/** Title row of a card: tinted icon, title, one-line description, optional action on the right. */
export function CardHeader({ icon, title, subtitle, action, tone = "purple" }: { icon?: ReactNode; title: string; subtitle?: ReactNode; action?: ReactNode; tone?: "purple" | "green" }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      {icon && <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5", tone === "green" ? "bg-emerald-50 text-emerald-600" : "bg-purple-50 text-zpurple")}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-lg font-bold leading-tight text-ink">{title}</h2>
        {subtitle && <p className="mt-1 text-sm leading-relaxed text-ink/55">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Bottom bar of a card that holds its save button. */
export function CardFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("-mx-5 -mb-5 mt-6 flex flex-wrap items-center justify-end gap-2 rounded-b-2xl border-t border-ink/[0.06] bg-mist/40 px-5 py-3.5", className)}>{children}</div>;
}

export function Badge({ children, tone = "pink", className }: { children: ReactNode; tone?: "pink" | "purple" | "green" | "amber" | "gray" | "red" | "blue"; className?: string }) {
  const tones = {
    pink: "bg-zpink-50 text-pink-600 ring-zpink-soft/60",
    purple: "bg-purple-50 text-zpurple ring-zpurple-soft/60",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-700 ring-amber-200",
    gray: "bg-mist text-ink/60 ring-ink/10",
    red: "bg-red-50 text-red-600 ring-red-200",
    blue: "bg-sky-50 text-sky-700 ring-sky-200",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", tones[tone], className)}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink/55">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon, trend, tone = "pink" }: { label: string; value: string; icon: ReactNode; trend?: string; tone?: "pink" | "purple" | "ink" | "green" }) {
  const tones = {
    pink: "from-zpink/15 to-zpink-50 text-pink-600",
    purple: "from-zpurple/15 to-purple-50 text-zpurple",
    ink: "from-ink/10 to-mist text-ink",
    green: "from-emerald-200/50 to-emerald-50 text-emerald-700",
  };
  return (
    <Card className="relative overflow-hidden">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-ink/55">{label}</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">{value}</p>
          {trend && <p className="mt-1 text-xs font-medium text-emerald-600">{trend}</p>}
        </div>
        <div className={cn("grid size-11 place-items-center rounded-xl bg-gradient-to-br", tones[tone])}>{icon}</div>
      </div>
    </Card>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zpurple-soft/60 bg-zpink-50/40 px-6 py-14 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-white text-zpurple shadow-sm">{icon}</div>
      <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink/55">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn("grid place-items-center py-20", className)}>
      <div className="relative size-10">
        <div className="absolute inset-0 animate-spin rounded-full border-4 border-zpink-50 border-t-zpurple" />
      </div>
    </div>
  );
}

/* ---------------- Modal ---------------- */

const noop = () => () => {};
/**
 * A pop-up. Drawn at the top level of the page (portal), so a parent with
 * blur / transform (e.g. a sticky header) can never squash or hide it.
 */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className={cn("relative max-h-[90vh] w-full overflow-y-auto rounded-3xl bg-white p-6 text-ink shadow-2xl", wide ? "max-w-3xl" : "max-w-lg")}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
              <button onClick={onClose} className="rounded-lg p-1.5 text-ink/50 hover:bg-mist hover:text-ink" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ---------------- Toasts ---------------- */

type ToastItem = { id: number; text: string; tone: "success" | "error" };
const useToasts = create<{ items: ToastItem[]; push: (t: Omit<ToastItem, "id">) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set((s) => ({ items: [...s.items, { ...t, id }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((x) => x.id !== id) })), 3200);
  },
  drop: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));

export const toast = {
  success: (text: string) => useToasts.getState().push({ text, tone: "success" }),
  error: (text: string) => useToasts.getState().push({ text, tone: "error" }),
};

export function Toaster() {
  const { items, drop } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40 }}
            onClick={() => drop(t.id)}
            className="pointer-events-auto flex cursor-pointer items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl"
          >
            {t.tone === "success" ? <CheckCircle2 className="size-5 text-zpink-soft" /> : <XCircle className="size-5 text-red-400" />}
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong";
}
