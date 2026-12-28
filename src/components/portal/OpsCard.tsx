"use client";

import { Archive, Banknote, QrCode, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Card, errMsg, toast } from "@/components/ui";
import { purgeDayData, updateStore } from "@/lib/api";
import type { Store } from "@/lib/types";
import { cn } from "@/lib/utils";
import { zeroGstShop } from "@/lib/gst";

function Choice({ on, onClick, icon, title, text, testid }: { on: boolean; onClick: () => void; icon: ReactNode; title: string; text: string; testid: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      className={cn("flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition", on ? "border-zpurple bg-zpink-50/60 shadow-sm" : "border-ink/10 hover:border-zpurple/40")}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", on ? "bg-brand text-white" : "bg-mist text-ink/50")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-bold">{title}</span>
        <span className="block text-xs text-ink/55">{text}</span>
      </span>
      <span className={cn("ml-auto mt-1 size-4 shrink-0 rounded-full border-2", on ? "border-zpurple bg-zpurple shadow-[inset_0_0_0_2px_#fff]" : "border-ink/20")} />
    </button>
  );
}

/** Settings → how customers pay, and whether daily order/bill data is kept. */
export function OpsCard({ store, onSaved }: { store: Store; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const payMode = store.design.payMode ?? "upi";
  const keep = store.design.keepRecords !== false;

  async function save(patch: Partial<Store["design"]>, msg: string) {
    setBusy(true);
    try {
      const next = { ...store, design: { ...store.design, ...patch } };
      await updateStore(store.id, { design: next.design });
      if (patch.keepRecords === false) await purgeDayData(next);
      await onSaved();
      toast.success(msg);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={cn(busy && "pointer-events-none opacity-70")}>
      <h2 className="font-display text-lg font-bold">Orders & payments</h2>
      <p className="mb-4 text-sm text-ink/50">Choose what fits your shop. You can change this any time.</p>

      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">How customers pay</p>
      <div className="space-y-2">
        <Choice on={payMode === "upi"} onClick={() => save({ payMode: "upi" }, "Customers can pay by UPI on their phone")} icon={<QrCode className="size-4" />} title="UPI on their phone + cash" text="After asking for the bill, customers see your UPI QR and can tap “I’ve paid”. You confirm it." testid="pay-upi" />
        <Choice on={payMode === "counter"} onClick={() => save({ payMode: "counter" }, "Customers pay at the counter")} icon={<Banknote className="size-4" />} title="Pay at the counter only" text="No QR on customers’ phones. They ask for the bill and pay staff (cash, card or your own UPI)." testid="pay-counter" />
      </div>

      <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wide text-ink/50">Daily data</p>
      {!zeroGstShop(store) ? (
        <p className="flex items-start gap-2 rounded-xl bg-mist p-3 text-xs text-ink/60" data-testid="keep-gst">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-zpurple" /> Your shop charges GST{store.settings?.gstin ? " (GSTIN added)" : ""}, so every bill is kept, as GST law requires. Wrong bill? Void it from Bills &amp; dues. Hiding or deleting bills is only for shops that are not registered for GST and charge 0% GST.
        </p>
      ) : (
      <div className="space-y-2">
        <Choice on={keep} onClick={() => save({ keepRecords: true }, "Orders and bills will be kept")} icon={<Archive className="size-4" />} title="Keep records" text="Keep all bills and orders for your accounts and sales reports." testid="keep-on" />
        <Choice
          on={!keep}
          onClick={() => {
            if (confirm("Delete finished orders and bills after each day? Bills from before today are deleted now and can’t be recovered.")) save({ keepRecords: false }, "Finished orders and bills will be deleted after each day");
          }}
          icon={<Trash2 className="size-4" />}
          title="Don’t keep daily data"
          text="For shops without GST. Finished orders and 0% GST bills are deleted automatically after each day (midnight, India time). Open tables and bills on credit are never touched. You can also hide or delete single bills."
          testid="keep-off"
        />
      </div>
      )}
      {!keep && zeroGstShop(store) && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-mist p-3 text-xs text-ink/60">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-zpurple" /> Customer names, phone numbers and amounts from earlier days are removed. Today’s sales still show until midnight.
        </p>
      )}
    </Card>
  );
}
