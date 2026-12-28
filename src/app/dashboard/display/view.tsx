"use client";

import { Maximize2, PartyPopper } from "lucide-react";
import { useEffect, useState } from "react";
import { QrImage } from "@/components/QR";
import { useStore } from "@/components/portal/StoreContext";
import type { Line } from "@/lib/types";
import { inr, upiLink } from "@/lib/utils";

type Msg =
  | { type: "bill"; store: string; upi: string; lines: Line[]; total: number; discount: number; tax: number }
  | { type: "paid"; store: string; total: number };

/**
 * Customer-facing screen: open it on a second monitor / tablet in the same
 * browser as Quick Bill. It shows the items, the total and a UPI QR with the
 * amount filled in, then "Thank you" when the bill is saved.
 */
export default function DisplayPage() {
  const { store } = useStore();
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(`zappshop-display-${store.id}`);
    let t: ReturnType<typeof setTimeout> | undefined;
    ch.onmessage = (e: MessageEvent<Msg>) => {
      clearTimeout(t);
      setMsg(e.data);
      if (e.data?.type === "paid") t = setTimeout(() => setMsg(null), 8000);
    };
    return () => { clearTimeout(t); ch.close(); };
  }, [store.id]);

  const upi = store.upi_id;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-gradient-to-br from-zpurple-deep via-zpurple to-zpink text-white" data-testid="customer-display">
      <button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="absolute right-4 top-4 rounded-xl bg-white/10 p-2 text-white/70 hover:bg-white/20" aria-label="Full screen"><Maximize2 className="size-5" /></button>
      <header className="p-8 text-center">
        {store.design.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.design.logo} alt="" className="mx-auto mb-3 size-20 rounded-2xl bg-white object-contain p-1" />
        ) : null}
        <h1 className="font-display text-4xl font-bold">{store.name}</h1>
      </header>
      {!msg || (msg.type === "bill" && !msg.lines.length) ? (
        <div className="grid flex-1 place-items-center text-center">
          <div><p className="font-display text-5xl font-bold">Welcome!</p><p className="mt-3 text-xl text-white/70">Your items will appear here</p></div>
        </div>
      ) : msg.type === "paid" ? (
        <div className="grid flex-1 place-items-center text-center">
          <div><PartyPopper className="mx-auto size-20" /><p className="mt-4 font-display text-6xl font-bold">Thank you!</p><p className="mt-3 text-2xl text-white/80">Paid {inr(msg.total)} · visit again</p></div>
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-8 overflow-hidden px-8 pb-8 md:grid-cols-[1.3fr_1fr]">
          <div className="overflow-y-auto rounded-3xl bg-white/10 p-6">
            <ul className="space-y-3 text-2xl">
              {msg.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span>{l.qty} × {l.name}</span>
                  <span className="tabular-nums">{inr(l.price * l.qty)}</span>
                </li>
              ))}
            </ul>
            {msg.discount > 0 && <p className="mt-4 flex justify-between border-t border-white/20 pt-3 text-xl text-white/80"><span>Discount</span><span>-{inr(msg.discount)}</span></p>}
            {msg.tax > 0 && <p className="mt-2 flex justify-between text-xl text-white/80"><span>GST</span><span>{inr(msg.tax)}</span></p>}
          </div>
          <div className="flex flex-col items-center justify-center rounded-3xl bg-white p-6 text-ink">
            <p className="text-xl text-ink/60">To pay</p>
            <p className="font-display text-6xl font-bold">{inr(msg.total)}</p>
            {upi && msg.total > 0 && (
              <>
                <QrImage text={upiLink(upi, store.name, msg.total, `${store.name} bill`)} className="mt-4 aspect-square w-full max-w-[280px]" />
                <p className="mt-2 text-ink/50">Scan with any UPI app</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
