"use client";

import { BellRing, Check, Crown, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, errMsg, toast } from "@/components/ui";
import { buyPlan, cancelAutopay, getAutopay } from "@/lib/billing";
import { useAsync } from "@/lib/hooks";
import { firstPayment, OFFER, useOffer } from "@/lib/offer";
import type { PlanId, Store } from "@/lib/types";
import { activePlan, cn, daysLeft, inr, PERIOD_IDS, PERIODS, periodSaving, planPrice, PLANS, type Period } from "@/lib/utils";

const PAID: PlanId[] = ["starter", "pro"];
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });

/**
 * Settings → Subscription. Every paid plan runs on autopay (UPI AutoPay or
 * card); the owner can cancel it any time and keeps the days already paid.
 */
export function SubscriptionCard({ store, ownerName, onChanged }: { store: Store; ownerName: string; onChanged: () => Promise<void> }) {
  const offer = useOffer();
  const [busy, setBusy] = useState<string | null>(null);
  const { data: autopay, reload } = useAsync(() => getAutopay(store.id), [store.id]);
  // Billing period picked in the switch (starts on the running autopay's period once known).
  const [picked, setPicked] = useState<Period | null>(null);
  const period: Period = picked ?? autopay?.period ?? "monthly";

  const current = activePlan(store);
  const autoOn = !!autopay && (autopay.status === "active" || autopay.status === "authenticated");
  const autoFailed = !!autopay && (autopay.status === "halted" || autopay.status === "pending");
  const expired = store.plan !== "free" && current === "free";
  const left = daysLeft(store.plan_expires_at);
  // Given by ZappShop with no end date (super admin): nothing to pay or renew.
  const lifetime = current !== "free" && !store.plan_expires_at && !autoOn;

  async function start(plan: PlanId) {
    if (autoOn && autopay && (autopay.plan !== plan || autopay.period !== period)) {
      const ok = window.confirm(
        `Switch to ${PLANS[plan].name} (${PERIODS[period].label.toLowerCase()})? Your current autopay (${PLANS[autopay.plan].name}, ${PERIODS[autopay.period].label.toLowerCase()}) is cancelled automatically once the new one is set up. Days you have left are carried over.`,
      );
      if (!ok) return;
    }
    setBusy(plan);
    try {
      const r = await buyPlan(store, plan, ownerName, true, period);
      if (r) {
        await Promise.all([onChanged(), reload()]);
        toast.success(`${PLANS[r.plan].name} plan is on · renews ${PERIODS[period].every}`);
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    const until = store.plan_expires_at ? fmt(store.plan_expires_at) : "the end of the paid period";
    if (!window.confirm(`Cancel autopay? You won’t be charged again. Your plan stays on until ${until}.`)) return;
    setBusy("cancel");
    try {
      await cancelAutopay(store.id);
      await reload();
      toast.success("Autopay cancelled");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  const offerOn = offer.active && period === "monthly";

  return (
    <Card className="h-fit" data-testid="subscription-card">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Subscription</h2>
        <Badge tone={current === "free" ? "gray" : "purple"}><Crown className="size-3" /> {PLANS[current].name}</Badge>
      </div>

      {/* Current status */}
      <div
        className={cn(
          "mt-4 rounded-2xl p-4",
          current === "free" ? "bg-mist" : autoOn ? "bg-gradient-to-br from-zpink-50 to-purple-50 ring-1 ring-zpurple/15" : "bg-amber-50 ring-1 ring-amber-200",
        )}
        data-testid="plan-status"
      >
        {current === "free" ? (
          <>
            <p className="font-bold">{expired ? `Your ${PLANS[store.plan].name} plan has ended` : "No plan yet"}</p>
            <p className="mt-0.5 text-sm text-ink/55">
              {expired ? "Renew below to open your dashboard and take orders again." : "Choose Starter or Pro below to start using ZappShop."}
            </p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-xl font-bold">{PLANS[current].name}</p>
              {lifetime ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700" data-testid="plan-lifetime">
                  Never ends
                </span>
              ) : autoOn ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700" data-testid="autopay-on">
                  <RefreshCw className="size-3" /> Autopay on
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700" data-testid="autopay-off">
                  Autopay off
                </span>
              )}
            </div>
            {store.plan_expires_at && (
              <p className="mt-1 text-sm text-ink/60" data-testid="plan-until">
                {autoOn ? (
                  <>Renews on <b className="text-ink">{fmt(store.plan_expires_at)}</b> · {inr(autopay!.amount)}/{PERIODS[autopay!.period].per}</>
                ) : (
                  <>
                    Ends on <b className="text-ink">{fmt(store.plan_expires_at)}</b>
                    {left <= 5 && left >= 0 && <span className="font-semibold text-amber-700"> · {left} day{left === 1 ? "" : "s"} left</span>}
                  </>
                )}
              </p>
            )}
            {lifetime ? (
              <p className="mt-1 text-sm text-ink/60">Given to you by ZappShop. Nothing to pay.</p>
            ) : autoOn ? (
              <button onClick={cancel} disabled={busy !== null} className="mt-3 text-xs font-semibold text-ink/50 underline-offset-2 hover:text-red-600 hover:underline disabled:opacity-50" data-testid="cancel-autopay">
                {busy === "cancel" ? "Cancelling…" : "Cancel autopay"}
              </button>
            ) : (
              <Button size="sm" className="mt-3 w-full" loading={busy === current} disabled={busy !== null && busy !== current} onClick={() => start(current)} data-testid="turn-on-autopay">
                <RefreshCw className="size-3.5" /> Turn on autopay ({PERIODS[period].label.toLowerCase()})
              </Button>
            )}
          </>
        )}
        {autoFailed && (
          <p className="mt-3 rounded-xl bg-white/70 p-2.5 text-xs font-semibold text-amber-800">
            Your last autopay charge didn’t go through. Turn autopay on again to keep your plan.
          </p>
        )}
      </div>

      {/* Billing period */}
      <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-mist p-1" role="tablist" data-testid="period-switch">
        {PERIOD_IDS.map((p) => {
          const best = Math.max(periodSaving("starter", p).percent, periodSaving("pro", p).percent);
          return (
            <button
              key={p}
              role="tab"
              aria-selected={period === p}
              onClick={() => setPicked(p)}
              className={cn("rounded-xl px-2 py-2 text-center text-xs font-bold transition", period === p ? "bg-white text-zpurple shadow-sm" : "text-ink/55 hover:text-ink")}
              data-testid={`period-${p}`}
            >
              {PERIODS[p].label}
              <span className={cn("block text-[10px] font-semibold", best ? "text-emerald-600" : "text-ink/40")}>{best ? `Save up to ${best}%` : offer.active ? `${OFFER.percent}% off 1st month` : "Pay monthly"}</span>
            </button>
          );
        })}
      </div>

      {/* Plans */}
      <div className="mt-3 space-y-3">
        {PAID.map((id) => {
          // "Your plan" = this plan with autopay on for the period shown (or this plan without autopay).
          const samePlan = current === id;
          const mine = samePlan && (autoOn ? autopay!.period === period : true);
          const isUpgrade = planPrice(id) > planPrice(current);
          const price = planPrice(id, period);
          const save = periodSaving(id, period);
          return (
            <div key={id} data-testid={`plan-${id}`} className={cn("rounded-2xl border p-4 transition", mine ? "border-zpurple bg-zpink-50/40" : "border-ink/10 hover:border-zpurple/40")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 font-bold">
                    {PLANS[id].name}
                    {mine && <span className="rounded-full bg-zpurple px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Your plan</span>}
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-bold" data-testid={`price-${id}`}>
                    {inr(price)}
                    <span className="text-sm font-medium text-ink/45">/{PERIODS[period].per}</span>
                  </p>
                </div>
                {save.percent > 0 ? (
                  <span className="shrink-0 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-white">SAVE {save.percent}%</span>
                ) : (
                  offerOn && !mine && <span className="shrink-0 rounded-full bg-zpink px-2 py-0.5 text-[10px] font-extrabold text-white">{OFFER.percent}% OFF 1st month</span>
                )}
              </div>
              {save.amount > 0 && (
                <p className="mt-1 text-xs font-semibold text-emerald-700">
                  <span className="text-ink/40 line-through">{inr(save.full)}</span> · you save {inr(save.amount)} · about {inr(Math.round(price / PERIODS[period].months))}/month
                </p>
              )}
              {offerOn && !mine && (
                <p className="mt-1 text-xs font-semibold text-zpurple">First month {inr(firstPayment(id, "monthly"))}, then {inr(price)}/month</p>
              )}
              <ul className="mt-3 space-y-1">
                {PLANS[id].features.slice(1, 4).map((x) => (
                  <li key={x} className="flex items-center gap-1.5 text-xs text-ink/60"><Check className="size-3 text-zpink" /> {x}</li>
                ))}
              </ul>
              {!mine && !lifetime && (
                <Button
                  size="sm"
                  variant={isUpgrade || current === "free" ? "primary" : "outline"}
                  className="mt-4 w-full"
                  loading={busy === id}
                  disabled={busy !== null && busy !== id}
                  onClick={() => start(id)}
                  data-testid={`choose-${id}`}
                >
                  {current === "free"
                    ? `Get ${PLANS[id].name} · ${PERIODS[period].label.toLowerCase()}`
                    : samePlan
                      ? `Switch to ${PERIODS[period].label.toLowerCase()} billing`
                      : isUpgrade
                        ? `Upgrade to ${PLANS[id].name}`
                        : `Switch to ${PLANS[id].name}`}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* How it works */}
      <ul className="mt-4 space-y-2 rounded-2xl bg-mist p-4 text-xs text-ink/60">
        <li className="flex gap-2"><RefreshCw className="mt-0.5 size-3.5 shrink-0 text-zpurple" /> Pay monthly, every 6 months or yearly. It renews automatically: approve once with UPI AutoPay (GPay, PhonePe, Paytm) or your card.</li>
        <li className="flex gap-2"><BellRing className="mt-0.5 size-3.5 shrink-0 text-zpurple" /> You get a reminder before every charge.</li>
        <li className="flex gap-2"><XCircle className="mt-0.5 size-3.5 shrink-0 text-zpurple" /> Cancel anytime here or in your UPI app. Your plan stays on until the paid period ends.</li>
        <li className="flex gap-2">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-zpurple" />
          <span>Secure payments by Razorpay. See our <a className="font-semibold underline" href="/refund-policy">refund policy</a>.</span>
        </li>
      </ul>
    </Card>
  );
}
