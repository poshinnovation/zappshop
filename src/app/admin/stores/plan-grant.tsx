"use client";

import { CalendarDays, Gift, Infinity as InfinityIcon, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Input } from "@/components/ui";
import type { PlanId, Store } from "@/lib/types";
import { activePlan, cn, PLANS } from "@/lib/utils";

const DAY = 86400000;
const STEPS: { label: string; days: number }[] = [
  { label: "+7 days", days: 7 },
  { label: "+1 month", days: 30 },
  { label: "+3 months", days: 90 },
  { label: "+6 months", days: 180 },
  { label: "+1 year", days: 365 },
];
/** New end date: continues from the current end if that is still ahead, else from today. */
function endAfter(fromIso: string | null, days: number) {
  return new Date(Math.max(fromIso ? new Date(fromIso).getTime() : 0, Date.now()) + days * DAY).toISOString();
}
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "long" });

/**
 * Super admin: give a store a plan for free (any length, or never-ending),
 * set an exact end date, or remove the plan. No payment is taken.
 */
export function PlanGrant({ store, onSave }: { store: Store; onSave: (p: Pick<Store, "plan" | "plan_expires_at">, msg: string) => Promise<void> }) {
  const [pick, setPick] = useState<Exclude<PlanId, "free">>(store.plan === "pro" ? "pro" : "starter");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const live = activePlan(store);
  const lifetime = store.plan !== "free" && !store.plan_expires_at;

  async function run(key: string, p: Pick<Store, "plan" | "plan_expires_at">, msg: string) {
    setBusy(key);
    try {
      await onSave(p, msg);
    } finally {
      setBusy(null);
    }
  }

  // Adding time to the same plan continues from its current end date; otherwise it starts today.
  function add(days: number) {
    const expires = endAfter(store.plan === pick ? store.plan_expires_at : null, days);
    return run(`d${days}`, { plan: pick, plan_expires_at: expires }, `${PLANS[pick].name} free until ${fmt(expires)}`);
  }

  return (
    <div className="space-y-4" data-testid="plan-grant">
      {/* Current state */}
      <div className={cn("rounded-2xl p-4", live === "free" ? "bg-red-50 ring-1 ring-red-100" : "bg-emerald-50 ring-1 ring-emerald-100")}>
        <p className="text-xs font-bold uppercase tracking-wide text-ink/50">Current plan</p>
        <p className="mt-1 font-display text-lg font-bold" data-testid="grant-current">
          {store.plan === "free" ? "No plan" : PLANS[store.plan].name}
          <span className="ml-2 text-sm font-semibold text-ink/55">
            {store.plan === "free"
              ? "· locked until a plan is given or bought"
              : lifetime
                ? "· never ends"
                : live === "free"
                  ? `· ended ${fmt(store.plan_expires_at!)}`
                  : `· until ${fmt(store.plan_expires_at!)}`}
          </span>
        </p>
      </div>

      {/* Give for free */}
      <div className="rounded-2xl border border-ink/10 p-4">
        <p className="flex items-center gap-2 text-sm font-bold"><Gift className="size-4 text-zpurple" /> Give a plan for free</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["starter", "pro"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPick(p)}
              className={cn("rounded-xl border p-2.5 text-sm font-bold", pick === p ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 hover:border-zpurple/40")}
              data-testid={`grant-pick-${p}`}
            >
              {PLANS[p].name}
              <span className="block text-xs font-medium text-ink/45">₹{PLANS[p].price}/mo value</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {STEPS.map((s) => (
            <Button key={s.days} size="sm" variant="outline" loading={busy === `d${s.days}`} disabled={!!busy} onClick={() => add(s.days)} data-testid={`grant-${s.days}`}>
              {s.label}
            </Button>
          ))}
          <Button
            size="sm"
            loading={busy === "forever"}
            disabled={!!busy}
            onClick={() => run("forever", { plan: pick, plan_expires_at: null }, `${PLANS[pick].name} given — never ends`)}
            data-testid="grant-forever"
          >
            <InfinityIcon className="size-3.5" /> Never ends
          </Button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-ink/40" />
          <Input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} className="flex-1" data-testid="grant-date" />
          <Button
            size="sm"
            variant="secondary"
            disabled={!date || !!busy}
            loading={busy === "date"}
            onClick={() => {
              const expires = new Date(`${date}T23:59:59+05:30`).toISOString();
              return run("date", { plan: pick, plan_expires_at: expires }, `${PLANS[pick].name} free until ${fmt(expires)}`);
            }}
            data-testid="grant-date-set"
          >
            Set end date
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink/45">
          No payment is taken. The owner gets full access straight away. Adding time to the same plan continues from its current end date.
        </p>
      </div>

      {store.plan !== "free" && (
        <button
          onClick={() => {
            if (window.confirm(`Remove ${store.name}'s plan? Their dashboard and ordering lock until a plan is given or bought. Nothing is deleted.`))
              run("remove", { plan: "free", plan_expires_at: null }, "Plan removed");
          }}
          disabled={!!busy}
          className="flex items-center gap-1.5 text-xs font-semibold text-ink/45 hover:text-red-600 disabled:opacity-50"
          data-testid="grant-remove"
        >
          <Trash2 className="size-3.5" /> Remove plan
        </button>
      )}
    </div>
  );
}
