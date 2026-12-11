import type { Metadata } from "next";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { ContactForm } from "@/components/ContactForm";
import { LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Contact Us",
  description: `Get in touch with ZappShop for help with your QR menu, orders, billing or subscription. Call or WhatsApp ${BUSINESS.phone} or email ${BUSINESS.email}.`,
  alternates: { canonical: "/contact" },
};

export default function Contact() {
  const rows = [
    { icon: Mail, label: "Email", value: BUSINESS.email, href: `mailto:${BUSINESS.email}` },
    { icon: Phone, label: "Phone", value: BUSINESS.phone, href: `tel:+${BUSINESS.whatsapp}` },
    { icon: MessageCircle, label: "WhatsApp", value: BUSINESS.phone, href: `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent("Hi ZappShop! ")}` },
    { icon: Clock, label: "Support hours", value: BUSINESS.supportHours },
    { icon: MapPin, label: "Address", value: BUSINESS.address, wide: true },
  ];
  return (
    <LegalPage title="Contact Us" intro="Questions about your store, an order, billing or your subscription? We’re happy to help.">
      <h2>{BUSINESS.legalName}</h2>
      <p>Operating {BUSINESS.brand} · zappshop.com</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className={`flex items-start gap-3 rounded-2xl bg-mist p-4 ${r.wide ? "sm:col-span-2" : ""}`}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-white"><r.icon className="size-5" /></span>
            <div className="min-w-0">
              <p className="!mt-0 text-xs font-bold uppercase tracking-wider text-ink/45">{r.label}</p>
              {r.href ? (
                <a href={r.href} className="break-words" {...(r.href.startsWith("https") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{r.value}</a>
              ) : (
                <p className="!mt-0.5 font-semibold !text-ink">{r.value}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <h2 id="message">Send us a message</h2>
      <p>Fill in the form and it comes straight to our inbox. We reply by email or WhatsApp.</p>
      <ContactForm />
      <h2>Response time</h2>
      <p>We reply to messages within 1 working day. For an urgent problem during service hours, call or WhatsApp us.</p>
      <h2>Already a customer?</h2>
      <p>
        Include your store link (for example zappshop.com/s/your-store) so we can help faster. You can <Link href="/login">log in to your dashboard</Link> any time.
      </p>
    </LegalPage>
  );
}
