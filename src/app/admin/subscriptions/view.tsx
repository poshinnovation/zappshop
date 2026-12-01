"use client";

import { AlertTriangle, Check } from "lucide-react";
import Link from "next/link";
import { Badge, Card, PageHeader, Spinner } from "@/components/ui";
import { adminListStores } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { PlanId } from "@/lib/types";
import { cn, daysUntil, inr, PLANS } from "@/lib/utils";

export default function AdminSubscriptions() {
  const { data: stores } = useAsync(() => adminListStores());
  if (!stores) return <Spinner />;
  const soon = stores
    .filter((s) => s.plan !== "free" && s.plan_expires_at && daysUntil(s.plan_expires_at) < 21)
    .sort((a, b) => a.plan_expires_at!.localeCompare(b.plan_expires_at!));
  const days = daysUntil;

  return (
    <div>
      <PageHeader title="Subscriptions" subtitle="Plans, revenue and renewals. Change a store’s plan from the Stores page." />
      <div className="grid gap-5 md:grid-cols-3">
        {(Object.keys(PLANS) as PlanId[]).map((id) => {
          const n = stores.filter((s) => s.plan === id && s.status === "active").length;
          return (
            <Card key={id} className={cn(id === "starter" && "ring-2 ring-zpink")}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">{PLANS[id].name}</h2>
                <Badge tone={id === "pro" ? "purple" : id === "starter" ? "pink" : "gray"}>{n} active</Badge>
              </div>
              <p className="mt-3 font-display text-3xl font-bold">₹{PLANS[id].price}<span className="text-sm font-medium text-ink/45">/month</span></p>
              <p className="mt-1 text-sm text-ink/55">Brings in <b className="text-zpurple">{inr(n * PLANS[id].price)}</b>/month</p>
              <ul className="mt-4 space-y-1.5">
                {PLANS[id].features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-ink/65"><Check className="size-3.5 text-zpink" /> {f}</li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>

      <Card className="mt-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><AlertTriangle className="size-5 text-amber-500" /> Renewing in the next 3 weeks</h2>
        {soon.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/45">No renewals coming up</p>
        ) : (
          <div className="mt-4 divide-y divide-ink/5">
            {soon.map((s) => {
              const d = days(s.plan_expires_at!);
              return (
                <div key={s.id} className="flex items-center gap-4 py-3">
                  <div className="flex-1">
                    <p className="font-semibold">{s.name}</p>
                    <p className="text-xs text-ink/45">{PLANS[s.plan].name} · {inr(PLANS[s.plan].price)}/mo</p>
                  </div>
                  <Badge tone={d <= 0 ? "red" : d <= 7 ? "amber" : "gray"}>{d <= 0 ? "Expired" : `${d} days left`}</Badge>
                  <Link href="/admin/stores" className="text-sm font-semibold text-zpurple hover:underline">Manage</Link>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <p className="mt-4 text-xs text-ink/45">Plans and prices live in <code>src/lib/utils.ts</code> (PLANS). Razorpay subscriptions can be connected later to automate renewals.</p>
    </div>
  );
}
