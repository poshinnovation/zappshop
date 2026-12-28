"use client";

import { createContext, useContext } from "react";
import type { Membership } from "@/lib/api";
import { can as canDo, OWNER_ACCESS } from "@/lib/perms";
import type { Access, Perm, Profile, Store } from "@/lib/types";

export type StoreCtx = {
  me: Profile;
  store: Store;
  /** Owner (all rights) or a staff member with permissions. */
  access: Access;
  /** All outlets this person can open (for the outlet switcher). */
  outlets: Membership[];
  refreshStore: () => Promise<void>;
};

export const StoreContext = createContext<StoreCtx | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside the dashboard");
  return ctx;
}

/** Can the signed-in person do this here? */
export function useCan() {
  const ctx = useContext(StoreContext);
  const a = ctx?.access ?? OWNER_ACCESS;
  return (p: Perm) => canDo(a, p);
}

export const isOwner = (a: Access) => a.role === "owner";
