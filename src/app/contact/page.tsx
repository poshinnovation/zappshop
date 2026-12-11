import type { Metadata } from "next";
import { ArrowRight, Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { ContactForm } from "@/components/ContactForm";
import { Logo } from "@/components/ui";
import { WhatsAppChat } from "@/components/WhatsAppChat";
import { BUSINESS, LEGAL_PAGES } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Contact Us",
  description: `Get in touch with ZappShop for help with your QR menu, orders, billing or subscription. Call or WhatsApp ${BUSINESS.phone} or email ${BUSINESS.email}.`,
  alternates: { canonical: "/contact" },
};

const waLink = `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent("Hi ZappShop! ")}`;

export default function Contact() {
  const rows = [
    { icon: Phone, label: "Call us", value: BUSINESS.phone, href: `tel:+${BUSINESS.whatsapp}` },
    { icon: Mail, label: "Email", value: BUSINESS.email, href: `mailto:${BUSINESS.email}` },
    { icon: Clock, label: "Support hours", value: BUSINESS.supportHours },
    { icon: MapPin, label: "Address", value: BUSINESS.address },
  ];

  return (
    <main className="min-h-screen overflow-x-clip bg-night text-white">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
          <Logo light />
          <nav className="flex items-center gap-4 text-sm font-semibold text-white/60 sm:gap-6">
            <Link href="/#pricing" className="hidden hover:text-zpurple-soft sm:inline">Pricing</Link>
            <Link href="/login" className="hover:text-zpurple-soft">Log in</Link>
            <Link href="/" className="hover:text-zpurple-soft">← Home</Link>
          </nav>
        </div>
      </header>

      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(147,51,234,.32),transparent_70%)]" />

        <section className="relative mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-zpurple-soft">Contact us</p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Let’s get your shop <span className="text-gradient">online.</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-white/70 sm:text-lg">
              Questions about ZappShop, a demo, your store, billing or your subscription? Message us. We reply within 1 working day, usually much sooner.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:mt-14 lg:grid-cols-5 lg:gap-8">
            {/* Contact details */}
            <aside className="min-w-0 space-y-4 lg:col-span-2">
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-4 rounded-3xl bg-[#25D366] p-5 text-white shadow-[0_10px_40px_rgba(37,211,102,0.35)] transition hover:brightness-105"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20">
                  <MessageCircle className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold uppercase tracking-wider text-white/80">Fastest reply</span>
                  <span className="block text-lg font-bold">Chat on WhatsApp</span>
                  <span className="block truncate text-sm text-white/85">{BUSINESS.phone}</span>
                </span>
                <ArrowRight className="size-5 shrink-0 transition group-hover:translate-x-1" />
              </a>

              <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
                {rows.map((r) => (
                  <div key={r.label} className="flex items-start gap-3 rounded-2xl p-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-white">
                      <r.icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-white/45">{r.label}</p>
                      {r.href ? (
                        <a href={r.href} className="break-words font-semibold text-white hover:text-zpurple-soft">{r.value}</a>
                      ) : (
                        <p className="break-words text-sm font-medium text-white/85">{r.value}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 text-sm leading-relaxed text-white/65">
                <p className="font-bold text-white">Already a customer?</p>
                <p className="mt-1">
                  Include your store link (for example zappshop.com/s/your-store) so we can help faster, or{" "}
                  <Link href="/login" className="font-semibold text-zpurple-soft hover:underline">log in to your dashboard</Link>.
                </p>
              </div>
            </aside>

            {/* Form */}
            <div id="message" className="min-w-0 scroll-mt-6 rounded-3xl bg-white p-5 text-ink shadow-2xl shadow-zpurple/10 sm:p-8 lg:col-span-3">
              <h2 className="font-display text-2xl font-bold">Send us a message</h2>
              <p className="mt-1 text-sm text-ink/60">It comes straight to our inbox. We reply by email or WhatsApp.</p>
              <ContactForm />
            </div>
          </div>
        </section>
      </div>

      <footer className="border-t border-white/10 px-4 py-8 sm:px-6">
        <nav className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-white/50" aria-label="Legal">
          {LEGAL_PAGES.map((p) => (
            <Link key={p.href} href={p.href} className="hover:text-zpurple-soft">{p.title}</Link>
          ))}
        </nav>
        <p className="mt-4 text-center text-xs text-white/35">© {BUSINESS.brand} · Operated by {BUSINESS.legalName}</p>
      </footer>

      <WhatsAppChat />
    </main>
  );
}
