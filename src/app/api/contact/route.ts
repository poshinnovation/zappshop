import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { BUSINESS } from "@/lib/legal";
import { SITE } from "@/lib/site";

/**
 * Contact form → email to BUSINESS.email (via FormSubmit, no account needed)
 * and a backup copy in Supabase table contact_messages (supabase/013).
 *
 * FormSubmit: the very first message sends an "Activate form" email to
 * BUSINESS.email. Click Activate once; after that every query arrives there.
 */

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  // Honeypot: real people never fill this hidden field.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const name = clean(body.name, 100);
  const email = clean(body.email, 200);
  const phone = clean(body.phone, 30);
  const business = clean(body.business, 150);
  const topic = clean(body.topic, 60) || "General question";
  const message = clean(body.message, 4000);

  if (!name || !message) return NextResponse.json({ error: "Please add your name and message." }, { status: 400 });
  if (!email && !phone) return NextResponse.json({ error: "Please add an email or phone number so we can reply." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "That email doesn’t look right." }, { status: 400 });

  const [emailed, saved] = await Promise.all([
    sendEmail({ name, email, phone, business, topic, message }),
    saveCopy({ name, email, phone, business, topic, message }),
  ]);

  if (!emailed && !saved) {
    return NextResponse.json(
      { error: `Couldn’t send right now. Please WhatsApp us on ${BUSINESS.phone} or email ${BUSINESS.email}.` },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true });
}

type Msg = { name: string; email: string; phone: string; business: string; topic: string; message: string };

async function sendEmail(m: Msg) {
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(BUSINESS.email)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: SITE.url,
        Referer: `${SITE.url}/contact`,
      },
      body: JSON.stringify({
        _subject: `ZappShop enquiry: ${m.topic} — ${m.name}`,
        _template: "table",
        _captcha: "false",
        ...(m.email ? { _replyto: m.email } : {}),
        Name: m.name,
        Email: m.email || "—",
        Phone: m.phone || "—",
        Business: m.business || "—",
        Topic: m.topic,
        Message: m.message,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = (await res.json().catch(() => ({}))) as { success?: string | boolean };
    return res.ok && String(data.success) !== "false";
  } catch {
    return false;
  }
}

async function saveCopy(m: Msg) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/contact_messages`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(m),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
