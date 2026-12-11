import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { BUSINESS } from "@/lib/legal";
import { SITE } from "@/lib/site";

/**
 * Contact form → email to BUSINESS.email, plus a backup copy in Supabase
 * table contact_messages (supabase/013).
 *
 * Email goes out through the info@ Gmail account (GMAIL_APP_PASSWORD in
 * Vercel); if that isn't set or fails, FormSubmit (already activated) is tried.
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

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ");

async function sendEmail(m: Msg) {
  return (await sendViaGmail(m)) || (await sendViaFormSubmit(m));
}

/**
 * Main route: send from the info@zappshop.com Google Workspace mailbox itself.
 * Needs Vercel env GMAIL_APP_PASSWORD (a Google "App password" for that account).
 */
async function sendViaGmail(m: Msg) {
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!pass) return false;
  const user = process.env.GMAIL_USER || BUSINESS.email;
  try {
    const { createTransport } = await import("nodemailer");
    const transport = createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
    const fields: [string, string][] = [
      ["Name", m.name],
      ["Email", m.email || "—"],
      ["Phone", m.phone || "—"],
      ["Business", m.business || "—"],
      ["Topic", m.topic],
    ];
    await transport.sendMail({
      from: `"ZappShop Website" <${user}>`,
      to: BUSINESS.email,
      ...(m.email ? { replyTo: `"${oneLine(m.name).replace(/"/g, "")}" <${m.email}>` } : {}),
      subject: oneLine(`ZappShop enquiry: ${m.topic} — ${m.name}`),
      text: `${fields.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nMessage:\n${m.message}`,
      html: `<table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">${fields
        .map(([k, v]) => `<tr><td style="color:#64748b"><b>${k}</b></td><td>${esc(v)}</td></tr>`)
        .join("")}</table><p style="font-family:sans-serif;font-size:14px;white-space:pre-wrap;margin-top:16px">${esc(m.message)}</p>`,
    });
    return true;
  } catch (e) {
    console.error("contact: Gmail send failed", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Backup route (no setup, but their servers are sometimes down). */
async function sendViaFormSubmit(m: Msg) {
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
      signal: AbortSignal.timeout(8000),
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
