"use client";

import { ChefHat, ExternalLink, Home, LayoutGrid, Palette, QrCode, Receipt, Settings, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { InstallBanner, InstallButton } from "@/components/KitchenApp";
import { OrderAlerts } from "@/components/portal/OrderAlerts";
import { Paywall } from "@/components/portal/Paywall";
import { Shell, type NavItem } from "@/components/portal/Shell";
import { StoreContext } from "@/components/portal/StoreContext";
import { Badge, Button, Card, errMsg, Field, Input, Logo, Spinner, toast } from "@/components/ui";
import { createStore, getImpersonation, getMyStore, getSession, purgeDayData, setImpersonation } from "@/lib/api";
import type { BusinessType, Profile, Store } from "@/lib/types";
import { activePlan, BUSINESS_TYPES, cn, PLANS } from "@/lib/utils";

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: Home, exact: true },
  { href: "/dashboard/orders", label: "Live orders", icon: LayoutGrid },
  { href: "/dashboard/kitchen", label: "Kitchen & staff", icon: ChefHat },
  { href: "/dashboard/billing", label: "Quick Bill", icon: Receipt },
  { href: "/dashboard/menu", label: "Menu & products", icon: UtensilsCrossed },
  { href: "/dashboard/design", label: "Design & website", icon: Palette },
  { href: "/dashboard/qr", label: "QR codes", icon: QrCode },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function Onboarding({ onDone }: { onDone: () => void }) {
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

export function DashboardGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [store, setStore] = useState<Store | null | undefined>(undefined);

  const load = useCallback(async () => {
    const p = await getSession();
    if (!p) return router.replace("/login");
    if (p.status === "blocked") return router.replace("/login");
    setMe(p);
    if (p.role === "super_admin" && !getImpersonation()) return router.replace("/admin");
    const st = await getMyStore();
    setStore(st);
    // Stores that turned off "Keep records": clear yesterday's finished orders and bills.
    if (st) purgeDayData(st).catch(() => {});
  }, [router]);

  useEffect(() => {
    // Async fetch: state is only set after the session/store requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const refreshStore = useCallback(async () => setStore(await getMyStore()), []);

  if (!me || store === undefined) return <Spinner className="min-h-screen" />;
  if (store === null) return <Onboarding onDone={load} />;

  const impersonating = me.role === "super_admin";
  const plan = PLANS[activePlan(store)];
  // No active plan (new sign-up or plan ended): pay first. Super admins viewing a store can still look around.
  if (activePlan(store) === "free" && !impersonating) return <Paywall me={me} store={store} onChanged={refreshStore} />;

  return (
    <StoreContext.Provider value={{ me, store, refreshStore }}>
      <Shell
        nav={NAV}
        me={me}
        badge={store.name}
        tabs={["/dashboard", "/dashboard/orders", "/dashboard/billing", "/dashboard/menu"]}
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
            <InstallButton app="owner" className="hidden sm:inline-flex" />
            <OrderAlerts store={store} />
            {store.status === "suspended" && <Badge tone="red">Suspended</Badge>}
            <span className="hidden sm:inline-flex"><Badge tone={plan.price === 0 ? "gray" : "purple"}>{plan.name} plan</Badge></span>
            <Link href={`/s/${store.slug}`} target="_blank" aria-label="View site">
              <Button variant="outline" size="sm">
                <ExternalLink className="size-3.5" /> <span className="hidden sm:inline">View site</span>
              </Button>
            </Link>
          </>
        }
      >
        {children}
      </Shell>
    </StoreContext.Provider>
  );
}
