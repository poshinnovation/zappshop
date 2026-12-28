# ZappShop ⚡

QR menus, table ordering, quick billing and store websites — one platform for restaurants, hotels, cafés, retail and every kind of shop.

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Framer Motion · React Three Fiber (3D) · Supabase (Postgres, Auth, Storage, Realtime)

## What's inside

| Area | URL (local) | Who |
|---|---|---|
| Marketing site (3D hero, parallax, scroll animations) | `/` | Everyone |
| Sign up / log in | `/signup`, `/login` | Store owners |
| Store owner portal | `/dashboard` | Owners and staff: overview, live orders (split / move / merge tables), Quick Bill (GST invoices, split payments, credit, coupons, loyalty, barcode, offline), bills & dues, reports (GST, HSN, GSTR-1, Tally), menu, inventory, customers & offers, bookings & waiter calls, staff & activity log, captain app, customer display, design, QR, settings |
| Super admin portal | `/admin` | You: platform stats, stores (plan, renewals, suspend, open their dashboard), users (block, password reset), subscriptions |
| Public store website + QR menu | `/s/<store-link>?table=T1` (`?kiosk=1` self-order tablet, `?book=1` booking) | Customers |
| Order number screen / TV menu | `/s/<store-link>/token`, `/s/<store-link>/board` | Counter TV |
| REST API | `/api/v1/...` with `Authorization: Bearer <key>` | Shop's own tools |

In production, the subdomains map automatically (see `src/proxy.ts`):
`app.zappshop.com` → owner portal, `admin.zappshop.com` → super admin, `<store>.zappshop.com` → store website.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3005 (port 3005, so it doesn't clash with other apps on 3000).

### Demo mode (no database needed)

Without Supabase keys, the app runs in **demo mode**: data is saved in your browser with sample stores. On the login page, use **Store owner** or **Super admin** to explore. **Reset demo data** restores the samples.

## Connect the real database (Supabase, free plan)

1. Create a free project at https://supabase.com (pick the Mumbai region for India).
2. In the dashboard, open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and click **Run**. Then run `supabase/013_contact_messages.sql`, `014_promo_codes.sql`, `015_pos_suite.sql`, `016_pos_more.sql` and `017_growth.sql` the same way, in that order (schema.sql covers up to 012). An existing database only needs the files it hasn't run yet.
   - Keep **Authentication → Email → Confirm email** on: staff accounts are matched by their confirmed email.
3. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.
4. Copy `.env.example` to `.env.local` and fill in:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   NEXT_PUBLIC_ROOT_DOMAIN=localhost:3005
   ```
5. Restart `npm run dev`, then sign up at `/signup`.
6. Make yourself super admin: in the SQL Editor, run
   ```sql
   update public.profiles set role = 'super_admin' where email = 'you@example.com';
   ```
7. Optional: in **Authentication → Providers → Email**, turn off "Confirm email" while testing.

Security: every table has Row Level Security. Owners only see their own store. Customers place orders through a database function that re-checks prices. Only a super admin can change plans or suspend stores.

## Deploy to Vercel

1. Push this repo to GitHub.
2. In Vercel, click **Add New → Project**, import the repo, and add the three env variables (set `NEXT_PUBLIC_ROOT_DOMAIN=zappshop.com`).
3. Add your domain in Vercel → **Domains**: `zappshop.com` and `*.zappshop.com` (wildcard subdomains need the domain's nameservers pointed to Vercel).
4. In Supabase → **Authentication → URL Configuration**, set the Site URL to `https://app.zappshop.com`.

## Project map

```
src/
  app/                 routes (landing, login, signup, dashboard/*, admin/*, s/[slug])
  components/
    landing/           marketing site + 3D scene
    portal/            sidebar shell, auth gates
    store/StoreSite    the public store website (also used for the live design preview)
    ui.tsx             buttons, cards, modals, toasts…
  lib/
    api.ts             all data access (demo ↔ Supabase)
    types.ts, utils.ts (plans & prices live here), seed.ts (demo data)
  proxy.ts             subdomain routing
supabase/schema.sql    database tables, security policies, functions
```

## Shop integrations (each shop uses its own accounts)

- **Daily WhatsApp summary**: set `CRON_SECRET` (any long random text) in Vercel → Environment Variables. `vercel.json` runs `/api/cron/daily` at 17:30 UTC (11 pm India) and sends each shop that turned it on its day's sales from its own WhatsApp Business number (template with 5 variables: shop, date, sales, bills, payments).
- **WhatsApp offers to all customers**: Customers → WhatsApp offers → "Send to all at once" with a Meta-approved Marketing template (owner only, 25 per request).

- **Online payments, auto-confirmed:** Settings → Online payments with the shop's Razorpay keys, plus a Razorpay webhook to `/api/pay/webhook` (event `payment_link.paid`). Needs `ZAPPSHOP_PAYMENT_SECRET` on the server.
- **WhatsApp bills:** Settings → WhatsApp bills with the shop's Meta WhatsApp Cloud API phone number ID, token and an approved 4-variable template.
- **Swiggy / Zomato:** `POST /api/v1/orders` with the shop's API key, from a middleware (e.g. UrbanPiper) or the shop's developer. Direct Swiggy / Zomato partner APIs need their approval.
- **GST e-invoice:** Reports → GST → E-invoice JSON, uploaded on the IRP portal (bulk upload). Direct IRN generation needs a GST Suvidha Provider account.
- **Wi-Fi / LAN printers:** ZappShop Android app 1.1 (`public/download/zappshop.apk`).
