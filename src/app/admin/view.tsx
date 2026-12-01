"use client";

import { motion } from "framer-motion";
import { IndianRupee, Receipt, ShoppingBag, Store, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { Badge, Card, PageHeader, Spinner, StatCard } from "@/components/ui";
import { adminListProfiles, adminListStores, adminPlatformCounts } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { PlanId } from "@/lib/types";
import { BUSINESS_TYPES, inr, PLANS, timeAgo } from "@/lib/utils";

export default function AdminOverview() {
  const { data } = useAsync(async () => {
    const [stores, profiles, counts] = await Promise.all([adminListStores(), adminListProfiles(), adminPlatformCounts()]);
    return { stores, profiles, counts };
  });
  if (!data) return <Spinner />;
  const { stores, profiles, counts } = data;
  const paying = stores.filter((s) => s.plan !== "free" && s.status === "active");
  const mrr = paying.reduce((s, x) => s + PLANS[x.plan].price, 0);
  const planCount = (["free", "starter", "pro"] as PlanId[]).map((p) => ({ p, n: stores.filter((s) => s.plan === p).length }));
  const byType = BUSINESS_TYPES.map((b) => ({ ...b, n: stores.filter((s) => s.business_type === b.id).length })).filter((b) => b.n > 0);

  return (
    <div>
      <PageHeader title="Platform overview" subtitle="Everything happening across ZappShop." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Monthly recurring revenue" value={inr(mrr)} icon={<IndianRupee className="size-5" />} tone="pink" />
        <StatCard label="Stores" value={String(stores.length)} icon={<Store className="size-5" />} tone="purple" trend={`${paying.length} paying`} />
        <StatCard label="Users" value={String(profiles.length)} icon={<Users className="size-5" />} tone="ink" />
        <StatCard label="Orders processed" value={counts.orders.toLocaleString("en-IN")} icon={<ShoppingBag className="size-5" />} tone="green" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <h2 className="font-display text-lg font-bold">Plans</h2>
          <div className="mt-5 space-y-4">
            {planCount.map(({ p, n }, i) => (
              <div key={p}>
                <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold">{PLANS[p].name}</span><span className="text-ink/50">{n} {n === 1 ? "store" : "stores"}</span></div>
                <div className="h-3 overflow-hidden rounded-full bg-mist">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${stores.length ? (n / stores.length) * 100 : 0}%` }} transition={{ delay: i * 0.1, duration: 0.8 }} className="h-full rounded-full bg-brand" />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className="font-display text-lg font-bold">Business types</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {byType.map((b) => (
              <span key={b.id} className="rounded-2xl bg-zpink-50 px-3 py-2 text-sm font-semibold">{b.emoji} {b.label} <b className="text-zpurple">{b.n}</b></span>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className="font-display text-lg font-bold">Merchant sales volume</h2>
          <p className="mt-1 text-sm text-ink/50">Billed by all stores through ZappShop</p>
          <p className="mt-4 font-display text-4xl font-bold text-gradient">{inr(counts.revenue)}</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink/55"><Receipt className="size-4" /> {counts.invoices.toLocaleString("en-IN")} bills <TrendingUp className="ml-2 size-4 text-emerald-500" /></p>
        </Card>
      </div>

      <Card className="mt-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Newest stores</h2>
          <Link href="/admin/stores" className="text-sm font-semibold text-zpurple hover:underline">See all →</Link>
        </div>
        <div className="divide-y divide-ink/5">
          {stores.slice(0, 6).map((s) => (
            <div key={s.id} className="flex items-center gap-4 py-3">
              <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: `linear-gradient(120deg, ${s.design.primary}, ${s.design.accent})` }}>{s.name[0]}</span>
              <div className="flex-1">
                <p className="font-semibold">{s.name}</p>
                <p className="text-xs text-ink/45">/{s.slug} · joined {timeAgo(s.created_at)}</p>
              </div>
              <Badge tone={s.plan === "pro" ? "purple" : s.plan === "starter" ? "pink" : "gray"}>{PLANS[s.plan].name}</Badge>
              {s.status === "suspended" && <Badge tone="red">Suspended</Badge>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
