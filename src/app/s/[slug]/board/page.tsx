"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Spinner } from "@/components/ui";
import { getPublicStore } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { inr, variantsOf } from "@/lib/utils";

/** Digital menu board for a TV: categories in pages that turn every 12 seconds. */
function MenuBoard() {
  const { slug } = useParams<{ slug: string }>();
  const { data, loading, reload } = useAsync(() => getPublicStore(slug), [slug]);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPage((p) => p + 1), 12_000);
    const r = setInterval(reload, 5 * 60_000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [reload]);

  if (loading && !data) return <Spinner className="min-h-screen" />;
  if (!data) return <main className="grid min-h-screen place-items-center bg-night text-white">Store not found</main>;
  const cats = data.categories
    .map((c) => ({ ...c, items: data.items.filter((i) => i.category_id === c.id && i.available !== false) }))
    .filter((c) => c.items.length);
  const PER = 3;
  const pages = Math.max(1, Math.ceil(cats.length / PER));
  const shown = cats.slice((page % pages) * PER, (page % pages) * PER + PER);
  const d = data.store.design;

  return (
    <main className="flex min-h-screen flex-col text-white" style={{ background: `linear-gradient(135deg, #0f172a, ${d.primary}55)` }} data-testid="menu-board">
      <header className="flex items-center gap-4 px-10 py-6">
        {d.logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.logo} alt="" className="size-16 rounded-2xl bg-white object-contain p-1" />
        )}
        <h1 className="font-display text-4xl font-bold">{data.store.name}</h1>
        <span className="ml-auto text-sm text-white/40">{pages > 1 ? `${(page % pages) + 1} / ${pages}` : ""}</span>
      </header>
      <div className="grid flex-1 gap-8 px-10 pb-10" style={{ gridTemplateColumns: `repeat(${Math.max(1, shown.length)}, minmax(0, 1fr))` }}>
        {shown.map((c) => (
          <section key={c.id}>
            <h2 className="mb-4 border-b border-white/15 pb-2 font-display text-3xl font-bold" style={{ color: d.accent }}>{c.name}</h2>
            <ul className="space-y-3">
              {c.items.slice(0, 14).map((i) => {
                const sizes = variantsOf(i);
                return (
                  <li key={i.id} className="flex items-baseline justify-between gap-4 text-2xl">
                    <span className="min-w-0">
                      {i.is_veg !== null && <span className={`mr-2 inline-block size-3 rounded-sm align-middle ${i.is_veg ? "bg-emerald-500" : "bg-red-500"}`} />}
                      {i.name}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums">{sizes.length > 1 ? sizes.map((v) => inr(v.price)).join(" / ") : inr(sizes[0]?.price ?? i.price)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner className="min-h-screen" />}>
      <MenuBoard />
    </Suspense>
  );
}
