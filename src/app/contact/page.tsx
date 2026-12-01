import type { Metadata } from "next";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Contact Us",
  description: "Get in touch with ZappShop for help with your QR menu, orders, billing or subscription.",
  alternates: { canonical: "/contact" },
};

export default function Contact() {
  const rows = [
    { icon: Mail, label: "Email", value: BUSINESS.email, href: `mailto:${BUSINESS.email}` },
    { icon: Phone, label: "Phone / WhatsApp", value: BUSINESS.phone, href: `tel:${BUSINESS.phone.replace(/\s/g, "")}` },
    { icon: MapPin, label: "Address", value: BUSINESS.address },
    { icon: Clock, label: "Support hours", value: BUSINESS.supportHours },
  ];
  return (
    <LegalPage title="Contact Us" intro="Questions about your store, an order, billing or your subscription? We’re happy to help.">
      <h2>{BUSINESS.legalName}</h2>
      <p>Operating {BUSINESS.brand} · zappshop.com</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className="flex items-start gap-3 rounded-2xl bg-mist p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-white"><r.icon className="size-5" /></span>
            <div className="min-w-0">
              <p className="!mt-0 text-xs font-bold uppercase tracking-wider text-ink/45">{r.label}</p>
              {r.href ? (
                <a href={r.href} className="break-words">{r.value}</a>
              ) : (
                <p className="!mt-0.5 font-semibold !text-ink">{r.value}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <h2>Response time</h2>
      <p>We reply to emails within 1 working day. For an urgent problem during service hours, call or WhatsApp us.</p>
      <h2>Already a customer?</h2>
      <p>
        Include your store link (for example zappshop.com/s/your-store) so we can help faster. You can <Link href="/login">log in to your dashboard</Link> any time.
      </p>
    </LegalPage>
  );
}
