"use client";

import { Eye, EyeOff, Loader2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, errMsg, Field, Input, toast } from "@/components/ui";
import { setNewPassword, startPasswordRecovery } from "@/lib/api";

/** Opened from the "reset password" email: choose a new password. */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "ready" | string>("checking");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    startPasswordRecovery()
      .then((problem) => setState(problem ?? "ready"))
      .catch(() => setState("This reset link is not valid. Ask for a new one."));
  }, []);

  if (state === "checking") {
    return (
      <AuthLayout title="Reset password" subtitle="Checking your link…">
        <div className="grid place-items-center py-10"><Loader2 className="size-8 animate-spin text-zpurple" /></div>
      </AuthLayout>
    );
  }

  if (state !== "ready") {
    return (
      <AuthLayout title="Link not working" subtitle="No problem, get a new one.">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-ink/5" data-testid="reset-bad">
          <TriangleAlert className="mx-auto size-11 text-amber-500" />
          <p className="mt-4 text-ink/70">{state}</p>
          <Link href="/forgot-password" className="mt-6 inline-block rounded-xl bg-brand px-5 py-3 font-semibold text-white">Send a new link</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="You’ll be logged in straight after.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 6) return toast.error("Password must be at least 6 characters");
          if (pw !== pw2) return toast.error("The two passwords don’t match");
          setSaving(true);
          try {
            const p = await setNewPassword(pw);
            toast.success("Password changed");
            router.replace(p?.role === "super_admin" ? "/admin" : "/dashboard");
          } catch (err) {
            const m = errMsg(err);
            toast.error(/different from the old/i.test(m) ? "Please choose a password different from your old one." : m);
            setSaving(false);
          }
        }}
      >
        <Field label="New password">
          <div className="relative">
            <Input type={show ? "text" : "password"} required minLength={6} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" className="pr-11" />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink/40 hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <Field label="Type it again">
          <Input type={show ? "text" : "password"} required autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Same password" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={saving}>
          Save new password
        </Button>
      </form>
    </AuthLayout>
  );
}
