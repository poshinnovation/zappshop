"use client";

import { LayoutDashboard, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, errMsg, Field, Input, toast } from "@/components/ui";
import { demoLoginAs, resetDemo, signIn } from "@/lib/api";
import { IS_DEMO } from "@/lib/config";
import { DEMO_ACCOUNTS } from "@/lib/seed";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function go(fn: () => Promise<{ role: string }>) {
    setLoading(true);
    try {
      const p = await fn();
      router.push(p.role === "super_admin" ? "/admin" : "/dashboard");
    } catch (e) {
      toast.error(errMsg(e));
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to manage your store.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          go(() => signIn(email, password));
        }}
      >
        <Field label="Email">
          <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@shop.com" />
        </Field>
        <Field label="Password">
          <Input type="password" required={!IS_DEMO} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <div className="-mt-2 flex justify-end">
          <Link href="/forgot-password" className="text-sm font-semibold text-zpurple hover:underline" data-testid="forgot-link">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Log in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-ink/55">
        New here?{" "}
        <Link href="/signup" className="font-semibold text-zpurple hover:underline">
          Create your store
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-ink/55">
        Kitchen staff?{" "}
        <Link href="/kitchen" className="font-semibold text-zpurple hover:underline" data-testid="kitchen-link">
          Open the kitchen screen
        </Link>
      </p>

      {IS_DEMO && (
        <div className="mt-8 rounded-2xl border border-zpurple-soft/60 bg-white p-5">
          <p className="text-sm font-bold text-ink">Demo mode</p>
          <p className="mt-1 text-xs text-ink/55">No database is connected yet, so data is saved in this browser. Try a sample account:</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" onClick={() => go(() => demoLoginAs(DEMO_ACCOUNTS.owner))}>
              <LayoutDashboard className="size-4" /> Store owner
            </Button>
            <Button variant="dark" onClick={() => go(() => demoLoginAs(DEMO_ACCOUNTS.admin))}>
              <ShieldCheck className="size-4" /> Super admin
            </Button>
          </div>
          <button
            className="mt-3 text-xs text-ink/45 underline hover:text-ink"
            onClick={() => {
              resetDemo();
              toast.success("Demo data reset");
            }}
          >
            Reset demo data
          </button>
        </div>
      )}
    </AuthLayout>
  );
}
