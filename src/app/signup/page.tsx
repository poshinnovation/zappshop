"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, errMsg, Field, Input, toast } from "@/components/ui";
import { signUp } from "@/lib/api";
import type { BusinessType } from "@/lib/types";
import { BUSINESS_TYPES, cn } from "@/lib/utils";

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: "", email: "", password: "", storeName: "", businessType: "restaurant" as BusinessType });
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  if (confirm) {
    return (
      <AuthLayout title="Check your inbox" subtitle="One last step.">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-ink/5">
          <MailCheck className="mx-auto size-12 text-zpurple" />
          <p className="mt-4 text-ink/70">
            We sent a confirmation link to <b>{form.email}</b>. Click it, then log in to finish setting up <b>{form.storeName}</b>.
          </p>
          <Link href="/login" className="mt-6 inline-block font-semibold text-zpurple hover:underline">Go to log in →</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your store" subtitle="Pick a plan after sign-up. Ready in under 5 minutes.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (form.password.length < 6) return toast.error("Password must be at least 6 characters");
          setLoading(true);
          try {
            const r = await signUp(form);
            if (r === "confirm-email") setConfirm(true);
            else {
              toast.success("Your store is ready! 🎉");
              router.push("/dashboard");
            }
          } catch (err) {
            toast.error(errMsg(err));
          } finally {
            setLoading(false);
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name">
            <Input required value={form.fullName} onChange={(e) => set("fullName", e.target.value)} placeholder="Full name" />
          </Field>
          <Field label="Store name">
            <Input required value={form.storeName} onChange={(e) => set("storeName", e.target.value)} placeholder="e.g. Chai & Co." />
          </Field>
        </div>
        <Field label="Business type">
          <div className="grid grid-cols-4 gap-2">
            {BUSINESS_TYPES.map((b) => (
              <button
                type="button"
                key={b.id}
                onClick={() => set("businessType", b.id)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border bg-white px-1 py-2.5 text-[11px] font-semibold transition",
                  form.businessType === b.id ? "border-zpurple bg-zpink-50 text-zpurple ring-4 ring-zpurple-soft/40" : "border-ink/10 text-ink/60 hover:border-zpurple/40",
                )}
              >
                <span className="text-xl">{b.emoji}</span>
                {b.label.split(" ")[0]}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Email">
          <Input type="email" required autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="you@shop.com" />
        </Field>
        <Field label="Password" hint="At least 6 characters">
          <Input type="password" required autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="••••••••" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Create my store
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-ink/55">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-zpurple hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}
