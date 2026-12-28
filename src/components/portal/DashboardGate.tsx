"use client";

import { BarChart3, Boxes, CalendarClock, ChefHat, ClipboardList, ExternalLink, FileText, Home, LayoutGrid, Lock, Palette, QrCode, Receipt, Settings, ShieldCheck, UserCog, Users, UtensilsCrossed, LifeBuoy } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { InstallBanner, InstallButton } from "@/components/KitchenApp";
import { OrderAlerts } from "@/components/portal/OrderAlerts";
import { Paywall } from "@/components/portal/Paywall";
import { Shell, type NavItem } from "@/components/portal/Shell";
import { StoreContext } from "@/components/portal/StoreContext";
import { Badge, Button, Card, errMsg, Field, Input, Logo, Spinner, toast } from "@/components/ui";
import { createStore, getImpersonation, getMyAccess, getSession, myMemberships, purgeDayData, setCurrentStore, setImpersonation, type Membership } from "@/lib/api";
import { can } from "@/lib/perms";
import type { BusinessType, Perm, Profile } from "@/lib/types";
import { cached } from "@/lib/offline";
import { activePlan, BUSINESS_TYPES, cn, PLANS } from "@/lib/utils";

/** Sidebar pages. need: a permission ("owner" = owner only; none = everyone). */
const NAV: (NavItem & { need?: Perm | "owner" | Perm[] })[] = [
  { href: "/dashboard", label: "Overview", icon: Home, exact: true },
  { href: "/dashboard/orders", label: "Live orders", icon: LayoutGrid, need: ["orders", "bill"] },
  { href: "/dashboard/captain", label: "Take order", icon: ClipboardList, need: "orders" },
  { href: "/dashboard/billing", label: "Quick Bill", icon: Receipt, need: "bill" },
  { href: "/dashboard/bills", label: "Bills & dues", icon: FileText, need: "bill" },
  { href: "/dashboard/reports", label: "Reports", icon: BarChart3, need: "reports" },
  { href: "/dashboard/menu", label: "Menu & products", icon: UtensilsCrossed, need: "menu" },
  { href: "/dashboard/inventory", label: "Inventory", icon: Boxes, need: "inventory" },
  { href: "/dashboard/customers", label: "Customers & offers", icon: Users, need: "customers" },
  { href: "/dashboard/reservations", label: "Bookings & calls", icon: CalendarClock, need: ["orders", "bill"] },
  { href: "/dashboard/kitchen", label: "Kitchen screen", icon: ChefHat, need: "owner" },
  { href: "/dashboard/staff", label: "Staff & audit", icon: UserCog },
  { href: "/dashboard/design", label: "Design & website", icon: Palette, need: "owner" },
  { href: "/dashboard/qr", label: "QR codes", icon: QrCode, need: "menu" },
  { href: "/dashboard/settings", label: "Settings", icon: Settings, need: "owner" },
  { href: "/dashboard/help", label: "Help", icon: LifeBuoy },
];

function allowed(m: Membership, need: (typeof NAV)[number]["need"]) {
  if (!need) return true;
  if (need === "owner") return m.access.role === "owner";
  return (Array.isArray(need) ? need : [need]).some((p) => can(m.access, p));
}

function Onboarding({ onDone, email }: { onDone: () => void; email?: string }) {
  const pending = typeof window !== "undefined" ? JSON.parse(localStorage.getItem("zappshop-pending-store") || "null") : null;
  const [name, setName] = useState<string>(pending?.name ?? "");
  const [type, setType] = useState<BusinessType>(pending?.businessType ?? "restaurant");
  const [loading, setLoading] = useState(false);
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-b from-zpink-50 to-white p-6">
      <Card className="w-full max-w-lg p-8">
        <Logo />
        <h1 className="mt-6 font-display text-2xl font-bold">Let’s set up your store</h1>
        <p className="mt-1 text-sm text-ink/55">You can change all of this later.</p>
        {email && (
          <p className="mt-4 rounded-xl bg-mist p-3 text-xs text-ink/60" data-testid="staff-wait">
            <b>Joining a team as staff?</b> Don’t create a store. Ask the owner to add <b>{email}</b> in <b>Staff &amp; audit</b>, then{" "}
            <button type="button" className="font-bold text-zpurple underline" onClick={onDone}>reload</button>.
          </p>
        )}
        <form
          className="mt-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            try {
              await createStore({ name, businessType: type });
              onDone();
            } catch (err) {
              toast.error(errMsg(err));
              setLoading(false);
            }
          }}
        >
          <Field label="Store name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chai & Co." />
          </Field>
          <div className="grid grid-cols-4 gap-2">
            {BUSINESS_TYPES.map((b) => (
              <button type="button" key={b.id} onClick={() => setType(b.id as BusinessType)} className={cn("rounded-xl border p-2 text-[11px] font-semibold", type === b.id ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 text-ink/60")}>
                <span className="block text-xl">{b.emoji}</span>
                {b.label.split(" ")[0]}
              </button>
            ))}
          </div>
          <Button type="submit" size="lg" className="w-full" loading={loading}>Create store</Button>
        </form>
      </Card>
    </main>
  );
}

/** Cache key for this person's stores (used to open the dashboard without internet). */
const p0 = () => "me";

export function DashboardGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Profile | null>(null);
  const [cur, setCur] = useState<Membership | null | undefined>(undefined);
  const [outlets, setOutlets] = useState<Membership[]>([]);

  const load = useCallback(async () => {
    const p = await getSession();
    if (!p) return router.replace("/login");
    if (p.status === "blocked") return router.replace("/login");
    setMe(p);
    if (p.role === "super_admin" && !getImpersonation()) return router.replace("/admin");
    const [m, all] = await Promise.all([cached(p0(), "access", getMyAccess), cached(p0(), "outlets", myMemberships)]);
    setOutlets(all);
    setCur(m);
    // Stores that turned off "Keep records": clear yesterday's finished orders and bills.
    if (m && m.access.role === "owner") purgeDayData(m.store).catch(() => {});
  }, [router]);

  useEffect(() => {
    // Async fetch: state is only set after the session/store requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const refreshStore = useCallback(async () => {
    const [m, all] = await Promise.all([cached(p0(), "access", getMyAccess), cached(p0(), "outlets", myMemberships)]);
    setOutlets(all);
    setCur(m);
  }, []);

  if (!me || cur === undefined) return <Spinner className="min-h-screen" />;
  if (cur === null) return <Onboarding onDone={load} email={me.email} />;

  const store = cur.store;
  const access = cur.access;
  const owner = access.role === "owner";
  const impersonating = me.role === "super_admin";
  const plan = PLANS[activePlan(store)];
  // No active plan (new sign-up or plan ended): pay first. Super admins viewing a store can still look around.
  if (activePlan(store) === "free" && !impersonating) {
    if (owner) return <Paywall me={me} store={store} onChanged={refreshStore} />;
    return (
      <main className="grid min-h-screen place-items-center bg-mist p-6 text-center">
        <Card className="max-w-md p-8">
          <Lock className="mx-auto size-10 text-zpurple" />
          <h1 className="mt-4 font-display text-xl font-bold">{store.name}’s plan has ended</h1>
          <p className="mt-2 text-sm text-ink/55">Ask the owner to renew ZappShop. Your staff login will work again right after.</p>
        </Card>
      </main>
    );
  }

  const nav = NAV.filter((n) => allowed(cur, n.need));
  const page = NAV.filter((n) => (n.exact ? pathname === n.href : pathname.startsWith(n.href))).sort((a, b) => b.href.length - a.href.length)[0];
  const blocked = page && !allowed(cur, page.need);
  const tabs = ["/dashboard", "/dashboard/orders", "/dashboard/billing", "/dashboard/menu", "/dashboard/captain", "/dashboard/reports"].filter((h) => nav.some((n) => n.href === h));

  return (
    <StoreContext.Provider value={{ me, store, access, outlets, refreshStore }}>
      <Shell
        nav={nav}
        me={me}
        badge={store.name}
        tabs={tabs}
        banner={
          <>
          <InstallBanner app="owner" />
          {impersonating && (
            <div className="no-print flex items-center justify-center gap-3 bg-brand px-4 py-2 text-sm font-semibold text-white">
              <ShieldCheck className="size-4" /> Viewing <u>{store.name}</u> as super admin
              <button
                className="rounded-lg bg-white/20 px-2.5 py-1 text-xs hover:bg-white/30"
                onClick={() => {
                  setImpersonation(null);
                  router.push("/admin/stores");
                }}
              >
                Exit
              </button>
            </div>
          )}
          </>
        }
        topRight={
          <>
            {outlets.length > 1 && (
              <select
                className="h-9 max-w-40 rounded-xl border border-ink/10 bg-white px-2 text-xs font-semibold"
                value={store.id}
                onChange={(e) => {
                  setCurrentStore(e.target.value);
                  refreshStore();
                  router.push("/dashboard");
                }}
                aria-label="Outlet"
                data-testid="outlet-switch"
              >
                {outlets.map((o) => (
                  <option key={o.store.id} value={o.store.id}>
                    {o.store.name}{o.access.role === "owner" ? "" : ` (${o.access.role})`}
                  </option>
                ))}
              </select>
            )}
            <InstallButton app="owner" className="hidden sm:inline-flex" />
            <OrderAlerts store={store} />
            {store.status === "suspended" && <Badge tone="red">Suspended</Badge>}
            {!owner && <span className="hidden sm:inline-flex"><Badge tone="blue">{access.role}</Badge></span>}
            <span className="hidden sm:inline-flex"><Badge tone={plan.price === 0 ? "gray" : "purple"}>{plan.name} plan</Badge></span>
            <Link href={`/s/${store.slug}`} target="_blank" aria-label="View site">
              <Button variant="outline" size="sm">
                <ExternalLink className="size-3.5" /> <span className="hidden sm:inline">View site</span>
              </Button>
            </Link>
          </>
        }
      >
        {blocked ? (
          <Card className="mx-auto max-w-md p-8 text-center" >
            <Lock className="mx-auto size-10 text-zpurple" />
            <h1 className="mt-4 font-display text-xl font-bold">No access</h1>
            <p className="mt-2 text-sm text-ink/55">Your role ({access.role}) can’t open {page.label}. Ask the owner if you need it.</p>
          </Card>
        ) : (
          children
        )}
      </Shell>
    </StoreContext.Provider>
  );
}
