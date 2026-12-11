"use client";

import { CheckCircle2, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { BUSINESS } from "@/lib/legal";

const TOPICS = ["General question", "I want a demo", "Pricing & plans", "Help with my store", "Billing / payment", "Printer / Quick Bill", "Partnership"];

export function ContactForm() {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || "Couldn’t send. Please try again.");
      form.reset();
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t send. Please try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
        <p className="!mt-3 font-display text-lg font-bold !text-ink">Thanks! Your message is on its way.</p>
        <p className="!mt-1 text-sm">We usually reply within 1 working day. For anything urgent, WhatsApp us on {BUSINESS.phone}.</p>
        <button type="button" onClick={() => setSent(false)} className="mt-4 text-sm font-semibold text-zpurple hover:underline">
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <Field label="Your name *">
        <Input name="name" required maxLength={100} autoComplete="name" placeholder="Full name" />
      </Field>
      <Field label="Shop / business name">
        <Input name="business" maxLength={150} autoComplete="organization" placeholder="e.g. City Food Café" />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" maxLength={200} autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field label="Phone / WhatsApp">
        <Input name="phone" type="tel" maxLength={30} autoComplete="tel" placeholder="+91 98765 43210" />
      </Field>
      <Field label="What’s it about?" className="sm:col-span-2">
        <Select name="topic" defaultValue={TOPICS[0]}>
          {TOPICS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
      </Field>
      <Field label="Message *" className="sm:col-span-2">
        <Textarea name="message" required maxLength={4000} rows={5} placeholder="Tell us how we can help…" />
      </Field>
      {/* Hidden from people; bots fill it in and get ignored. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className="sm:col-span-2">
        {error && <p className="!mt-0 mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium !text-red-700">{error}</p>}
        <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
          {!sending && <Send className="size-4" />} Send message
        </Button>
        <p className="!mt-2 text-xs !text-ink/45">Add an email or phone number so we can reply.</p>
      </div>
    </form>
  );
}
