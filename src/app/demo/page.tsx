"use client";

import { useEffect, useState } from "react";
import { StoreSite } from "@/components/store/StoreSite";
import { Spinner } from "@/components/ui";
import { buildSeed } from "@/lib/seed";
import type { PublicStore } from "@/lib/types";

/** Sample café menu linked from the marketing site. Nothing here touches the database. */
export default function DemoStore() {
  const [data, setData] = useState<PublicStore | null>(null);

  useEffect(() => {
    const seed = buildSeed();
    const store = seed.stores.find((s) => s.id === "s-chai")!;
    // Built after mount because the sample data uses the current date.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData({
      store: { ...store, design: { ...store.design, coverImage: "/images/cafe-counter.jpg", heroSubtitle: "This is a sample menu. Add items and place a test order — nothing is saved." } },
      categories: seed.categories.filter((c) => c.store_id === store.id),
      items: seed.items.filter((i) => i.store_id === store.id),
    });
  }, []);

  if (!data) return <Spinner className="min-h-screen" />;
  return <StoreSite demo store={data.store} categories={data.categories} items={data.items} tableLabel="T4" />;
}
