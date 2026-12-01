"use client";

import { createContext, useContext } from "react";
import type { Profile, Store } from "@/lib/types";

export type StoreCtx = { me: Profile; store: Store; refreshStore: () => Promise<void> };

export const StoreContext = createContext<StoreCtx | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside the dashboard");
  return ctx;
}
