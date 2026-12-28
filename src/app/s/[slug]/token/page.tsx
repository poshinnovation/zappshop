"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Spinner } from "@/components/ui";
import { tokenBoard } from "@/lib/pos";

/** TV screen for the counter: order numbers being prepared and ready to collect. */
function TokenBoard() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<{ name: string; preparing: number[]; ready: number[] } | null>(null);
  const [err, setErr] = useState("");
  const [flash, setFlash] = useState<number[]>([]);

  useEffect(() => {
    let live = true;
    let last: number[] = [];
    const load = async () => {
      try {
        const d = await tokenBoard(slug);
        if (!live) return;
        if (!d) return setErr("Store not found");
        const fresh = d.ready.filter((n) => !last.includes(n));
        if (last.length && fresh.length) {
          setFlash(fresh);
          try {
            const ctx = new AudioContext();
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.frequency.value = 880;
            g.gain.setValueAtTime(0.3, ctx.currentTime);
            g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
            o.connect(g).connect(ctx.destination);
            o.start();
            o.stop(ctx.currentTime + 0.8);
          } catch { /* browsers block sound until the screen is tapped once */ }
          setTimeout(() => setFlash([]), 6000);
        }
        last = d.ready;
        setData(d);
        setErr("");
      } catch (e) {
        if (live) setErr(e instanceof Error ? e.message : "Offline");
      }
    };
    load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, [slug]);

  return (
    <main className="flex min-h-screen flex-col bg-night text-white" data-testid="token-board">
      <header className="flex items-center justify-between px-8 py-5">
        <h1 className="font-display text-3xl font-bold">{data?.name ?? "…"}</h1>
        {err && <span className="text-sm text-amber-300">{err}</span>}
      </header>
      <div className="grid flex-1 gap-6 px-8 pb-8 md:grid-cols-2">
        <section className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
          <h2 className="mb-6 text-center font-display text-3xl font-bold text-amber-300">Preparing</h2>
          <div className="flex flex-wrap justify-center gap-4">
            {(data?.preparing ?? []).map((n) => <span key={n} className="rounded-2xl bg-white/10 px-6 py-3 font-display text-5xl font-bold tabular-nums">{n}</span>)}
          </div>
        </section>
        <section className="rounded-3xl bg-emerald-500/10 p-6 ring-1 ring-emerald-400/30">
          <h2 className="mb-6 text-center font-display text-3xl font-bold text-emerald-300">Ready to collect</h2>
          <div className="flex flex-wrap justify-center gap-4">
            {(data?.ready ?? []).map((n) => <span key={n} className={`rounded-2xl px-6 py-3 font-display text-6xl font-bold tabular-nums ${flash.includes(n) ? "animate-pulse bg-emerald-400 text-night" : "bg-emerald-500/25"}`}>{n}</span>)}
          </div>
        </section>
      </div>
      <p className="pb-4 text-center text-xs text-white/30">Powered by ZappShop</p>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner className="min-h-screen" />}>
      <TokenBoard />
    </Suspense>
  );
}
