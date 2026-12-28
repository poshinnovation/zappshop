"use client";

import { Store } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StoreSite } from "@/components/store/StoreSite";
import { Spinner } from "@/components/ui";
import { getPublicStore } from "@/lib/api";
import { useAsync } from "@/lib/hooks";

function PublicStore() {
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const table = params.get("table");
  const { data, loading } = useAsync(() => getPublicStore(slug), [slug]);

  if (loading) return <Spinner className="min-h-screen" />;
  if (!data) {
    return (
      <main className="grid min-h-screen place-items-center bg-zpink-50 p-6 text-center">
        <div>
          <Store className="mx-auto size-12 text-zpurple" />
          <h1 className="mt-4 font-display text-2xl font-bold">Store not found</h1>
          <p className="mt-1 text-ink/55">This link doesn’t match any store.</p>
          <Link href="/" className="mt-6 inline-block font-semibold text-zpurple hover:underline">Go to ZappShop →</Link>
        </div>
      </main>
    );
  }
  return <StoreSite store={data.store} categories={data.categories} items={data.items} tableLabel={table} kiosk={params.get("kiosk") === "1"} book={params.get("book") === "1"} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner className="min-h-screen" />}>
      <PublicStore />
    </Suspense>
  );
}
