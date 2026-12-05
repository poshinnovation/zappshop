"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, errMsg, Field, Input, toast } from "@/components/ui";
import { sendPasswordReset } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle="We’ve sent you a link.">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-ink/5" data-testid="reset-sent">
          <MailCheck className="mx-auto size-12 text-zpurple" />
          <p className="mt-4 text-ink/70">
            If <b>{email}</b> has a ZappShop account, a <b>reset password</b> link is on its way. Open it on this phone or computer to choose a new password.
          </p>
          <p className="mt-3 text-sm text-ink/50">Not there in 5 minutes? Check your Spam or Promotions folder.</p>
          <button onClick={() => setSent(false)} className="mt-5 text-sm font-semibold text-zpurple hover:underline">Send again</button>
          <Link href="/login" className="mt-2 block text-sm font-semibold text-ink/55 hover:underline">← Back to log in</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="Enter your email and we’ll send you a link to set a new one.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setLoading(true);
          try {
            await sendPasswordReset(email);
            setSent(true);
          } catch (err) {
            const m = errMsg(err);
            toast.error(/rate|seconds|too many/i.test(m) ? "Too many tries. Please wait a few minutes and try again." : m);
          } finally {
            setLoading(false);
          }
        }}
      >
        <Field label="Email">
          <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@shop.com" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Send reset link
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-ink/55">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-zpurple hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}
