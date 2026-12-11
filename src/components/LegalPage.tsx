import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import { WhatsAppChat } from "@/components/WhatsAppChat";
import { BUSINESS, LEGAL_PAGES } from "@/lib/legal";

/** Shared, readable layout for the policy pages. */
export function LegalPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-night text-white">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <Logo light />
          <Link href="/" className="text-sm font-semibold text-white/60 hover:text-zpurple-soft">← Back to home</Link>
        </div>
      </header>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,rgba(147,51,234,.28),transparent_70%)]" />
        <article className="relative mx-auto max-w-3xl px-6 pb-20 pt-14">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-zpurple-soft">Legal</p>
          <h1 className="mt-2 font-display text-4xl font-bold sm:text-5xl">{title}</h1>
          <p className="mt-3 text-sm text-white/45">Last updated: {BUSINESS.updated}</p>
          {intro && <p className="mt-6 text-lg leading-relaxed text-white/75">{intro}</p>}
          <div className="mt-8 rounded-3xl bg-white p-6 text-ink shadow-2xl shadow-zpurple/10 sm:p-10 [&_a]:font-semibold [&_a]:text-zpurple [&_a:hover]:underline [&_h2]:mt-9 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2:first-child]:mt-0 [&_li]:mt-1.5 [&_p]:mt-3 [&_p]:leading-relaxed [&_p]:text-ink/75 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ul]:text-ink/75">
            {children}
          </div>
        </article>
      </div>
      <footer className="border-t border-white/10 px-6 py-8">
        <nav className="mx-auto flex max-w-4xl flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-white/50">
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

/** Contact block reused at the end of each policy. */
export function ContactBlock() {
  return (
    <>
      <h2>Contact us</h2>
      <p>
        {BUSINESS.legalName} (operating {BUSINESS.brand})
        <br />
        Email: <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
        <br />
        Phone / WhatsApp: <a href={`tel:+${BUSINESS.whatsapp}`}>{BUSINESS.phone}</a>
        <br />
        Address: {BUSINESS.address}
      </p>
    </>
  );
}
