"use client";

import { ChevronDown, LifeBuoy, Mail, MessageCircle, Phone, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card, Input, PageHeader } from "@/components/ui";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Short how-to answers for shop owners and staff, with links to the right page. */
const HELP: { topic: string; q: string; a: string; href?: string }[] = [
  { topic: "Offers", q: "How do I run a happy hour?", a: "Settings → Offers, timings & memberships → Add happy hour. Pick the time, days, % off and (optionally) categories. Prices drop by themselves at the counter, in the captain app and on the QR menu.", href: "/dashboard/settings" },
  { topic: "Offers", q: "How do I show breakfast only in the morning?", a: "Settings → Offers → Menu timings. Give the category a from and to time. Customers see it only then; staff can still bill it any time.", href: "/dashboard/settings" },
  { topic: "Offers", q: "How do I make a combo / meal deal?", a: "Menu → Add item (e.g. “Burger Meal”, its combo price) → More options → Combo: add the items inside. The kitchen sees what’s inside and stock of each item is used.", href: "/dashboard/menu" },
  { topic: "Offers", q: "How do gift cards, wallet and memberships work?", a: "Customers → Gift cards → Sell. Wallet and memberships: open a customer → add money or sell a plan (plans are set in Settings → Offers). At billing, add the customer’s mobile: members get their discount by themselves, and Checkout shows “Wallet” and “Gift card” to pay.", href: "/dashboard/customers" },
  { topic: "Money", q: "How do I see my real profit?", a: "Reports → Expenses: add rent, salaries, gas and supplies. Reports → Profit & loss then shows sales − cost of items − commission − expenses.", href: "/dashboard/reports" },
  { topic: "Money", q: "How do I check my Swiggy / Zomato payout?", a: "Download the payout CSV from the partner app, then Reports → Swiggy / Zomato payouts → upload it. It shows orders paid short and bills missing from the payout.", href: "/dashboard/reports" },
  { topic: "Money", q: "Can I get my daily sales on WhatsApp?", a: "Overview → Today’s summary opens WhatsApp with the numbers ready (free). For an automatic message every night, connect WhatsApp Business in Settings and turn on “Daily sales summary” in Offers.", href: "/dashboard" },
  { topic: "Customers", q: "How do I get more Google reviews?", a: "Settings → Offers → paste your Google review link. Customers who rate you 4–5★ after ordering get a “Share it on Google” button.", href: "/dashboard/settings" },
  { topic: "Start", q: "How do I set up my shop?", a: "Add your menu (Menu → Add item or Import), add tables (QR codes), set GST and charges (Settings → GST & billing), then print the QR codes and put them on tables.", href: "/dashboard/menu" },
  { topic: "Start", q: "How do I add my staff?", a: "Staff & activity → Add staff. Type their email and pick a role. They sign up with that same email and see only what you allowed.", href: "/dashboard/staff" },
  { topic: "Billing", q: "How do I make a quick bill at the counter?", a: "Quick Bill → tap items (or scan a barcode / type the short code and press Enter) → choose payment → Save. Hold a bill to serve the next customer first.", href: "/dashboard/billing" },
  { topic: "Billing", q: "How do I split a table's bill?", a: "Live orders → the table's bill → Split bill. Choose how many of each item go on each bill and the payment for each, then save.", href: "/dashboard/orders" },
  { topic: "Billing", q: "A customer pays later (credit). What do I do?", a: "In Bill & pay choose Credit and add their mobile number. Collect it later in Bills & dues → Money owed.", href: "/dashboard/bills" },
  { topic: "Billing", q: "I made a wrong bill.", a: "Bills & dues → open the bill → Void, with a reason. GST bills can't be deleted; shops with 0% GST and no GSTIN can also hide or delete bills.", href: "/dashboard/bills" },
  { topic: "Billing", q: "The internet went off.", a: "Keep billing. Bills are saved on the device and upload by themselves when the internet is back (see 'Not uploaded' in Bills & dues). Open the dashboard once while online so it also opens offline." },
  { topic: "Payments", q: "Can payments be confirmed automatically?", a: "Yes, with your own Razorpay account: Settings → Online payments. Customers tap 'Pay online' on the QR menu, or you show the Payment QR from the table's bill. When the money arrives, the bill is made by itself.", href: "/dashboard/settings" },
  { topic: "GST", q: "Where are my GST reports?", a: "Reports → GST: GST by rate, HSN summary, GSTR-1 B2B / B2CS files and the e-invoice file. Give them to your CA or upload on the GST portal.", href: "/dashboard/reports" },
  { topic: "GST", q: "How do I send data to Tally?", a: "Reports → Tally XML. In Tally: Gateway → Import → Vouchers, pick the file. Create the ledgers named in the file first (Cash, UPI, Sales, Output CGST/SGST…).", href: "/dashboard/reports" },
  { topic: "Kitchen", q: "How do I use a kitchen tablet?", a: "Kitchen screen → copy the kitchen link and code, open it on the tablet. In its printer settings you can choose a section (e.g. Bar) so it only shows those dishes.", href: "/dashboard/kitchen" },
  { topic: "Kitchen", q: "My printer is Wi-Fi / LAN, not Bluetooth.", a: "Use the ZappShop Android app: Print → in 'Choose your printer' type the printer's IP address under Wi-Fi / LAN printer. Browsers can't print to network printers directly." },
  { topic: "Stock", q: "How does stock go down?", a: "Turn on 'Track stock' on an item (Menu). Every bill takes it out. For raw materials, add them in Inventory and a recipe on the dish. Record purchases to add stock.", href: "/dashboard/inventory" },
  { topic: "Customers", q: "How do loyalty points work?", a: "Settings → Features → Loyalty. Customers earn points on bills with their mobile number and use them as a discount at billing.", href: "/dashboard/customers" },
  { topic: "Online", q: "Can I take Swiggy / Zomato orders here?", a: "Add them as channels with their commission (Settings → Features) and enter the orders with that channel. For automatic import, a middleware (or your developer) can send orders to the ZappShop API (Settings → API & webhooks → create_order)." },
  { topic: "Online", q: "Can customers book a table or appointment?", a: "Settings → Features → Table booking. Share the booking link from Bookings. Salons can pick a service and stylist.", href: "/dashboard/reservations" },
];

export default function HelpPage() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(0);
  const list = HELP.map((h, i) => ({ ...h, i })).filter((h) => !q.trim() || `${h.q} ${h.a} ${h.topic}`.toLowerCase().includes(q.trim().toLowerCase()));
  const wa = SITE.phone.replace(/\D/g, "");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Help" subtitle="Quick answers, and real people on WhatsApp if you're stuck." />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <a href={`https://wa.me/${wa}?text=${encodeURIComponent("Hi ZappShop, I need help with my shop")}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200"><MessageCircle className="size-5" /> WhatsApp support</a>
        <a href={`tel:${SITE.phone}`} className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm font-semibold ring-1 ring-ink/10"><Phone className="size-5 text-zpurple" /> {SITE.phone}</a>
        <a href={`mailto:${SITE.email}`} className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm font-semibold ring-1 ring-ink/10"><Mail className="size-5 text-zpurple" /> {SITE.email}</a>
      </div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
        <Input className="pl-9" placeholder="Search help (e.g. split bill, GST, printer)" value={q} onChange={(e) => setQ(e.target.value)} data-testid="help-search" />
      </div>
      <Card className="divide-y divide-ink/5 p-0">
        {list.map((h) => (
          <div key={h.i}>
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen(open === h.i ? null : h.i)}>
              <span className="rounded-full bg-mist px-2 py-0.5 text-[11px] font-bold text-ink/55">{h.topic}</span>
              <span className="flex-1 font-semibold">{h.q}</span>
              <ChevronDown className={cn("size-4 text-ink/40 transition", open === h.i && "rotate-180")} />
            </button>
            {open === h.i && (
              <div className="px-4 pb-4 text-sm text-ink/70">
                {h.a}
                {h.href && <Link href={h.href} className="ml-1 font-semibold text-zpurple">Open →</Link>}
              </div>
            )}
          </div>
        ))}
        {!list.length && <p className="flex items-center gap-2 p-6 text-sm text-ink/50"><LifeBuoy className="size-4" /> Nothing found. Ask us on WhatsApp.</p>}
      </Card>
    </div>
  );
}
