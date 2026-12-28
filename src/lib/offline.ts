"use client";

/**
 * Offline billing: Quick Bill keeps working when the internet drops.
 * - The menu is cached on this device after each successful load.
 * - Bills made offline are kept on this device with a private id (local_id)
 *   and uploaded automatically when the connection is back (only once).
 */
import { useEffect, useState } from "react";
import { saveBills, type BillDraft } from "./api";
import { IS_DEMO } from "./config";
import type { Invoice } from "./types";

const QUEUE = (storeId: string) => `zappshop-offline-bills-${storeId}`;
const CACHE = (storeId: string, what: string) => `zappshop-cache-${storeId}-${what}`;
const EVENT = "zappshop-offline-change";

type Queued = { bills: BillDraft[]; orderIds: string[]; at: string };

/** True when the error means "no internet" (not a real error from the server). */
export function isNetworkError(e: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const m = e instanceof Error ? e.message : String(e);
  return /Failed to fetch|NetworkError|Load failed|network|ERR_INTERNET|fetch failed|timeout/i.test(m);
}

/** Load something, remember it on this device, and use the saved copy when offline. */
export async function cached<T>(storeId: string, what: string, load: () => Promise<T>): Promise<T> {
  try {
    const v = await load();
    try {
      localStorage.setItem(CACHE(storeId, what), JSON.stringify(v));
    } catch {
      /* storage full: carry on without the cache */
    }
    return v;
  } catch (e) {
    const raw = localStorage.getItem(CACHE(storeId, what));
    if (raw && isNetworkError(e)) return JSON.parse(raw) as T;
    throw e;
  }
}

function readQueue(storeId: string): Queued[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE(storeId)) || "[]");
  } catch {
    return [];
  }
}
function writeQueue(storeId: string, q: Queued[]) {
  localStorage.setItem(QUEUE(storeId), JSON.stringify(q));
  window.dispatchEvent(new Event(EVENT));
}

/** Keep bills on this device until they can be uploaded. Returns them as shown on screen. */
export function queueBills(storeId: string, bills: BillDraft[], orderIds: string[] = []): Invoice[] {
  const at = new Date().toISOString();
  const withIds = bills.map((b) => ({ ...b, local_id: b.local_id ?? `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, created_at: b.created_at ?? at }));
  writeQueue(storeId, [...readQueue(storeId), { bills: withIds, orderIds, at }]);
  return withIds.map((b) => ({ ...b, id: b.local_id!, store_id: storeId, number: 0, created_at: b.created_at!, pending: true, status: b.status ?? "paid" }) as Invoice);
}

export const pendingCount = (storeId: string) => readQueue(storeId).reduce((n, q) => n + q.bills.length, 0);
export const pendingBills = (storeId: string): Invoice[] =>
  readQueue(storeId).flatMap((q) => q.bills.map((b) => ({ ...b, id: b.local_id!, store_id: storeId, number: 0, created_at: b.created_at!, pending: true }) as Invoice));

let syncing = false;

/** Upload bills made offline. Stops at the first network problem; keeps bills the server refuses so nothing is lost. */
export async function syncPending(storeId: string): Promise<{ done: number; failed: string | null }> {
  if (syncing || IS_DEMO) return { done: 0, failed: null };
  syncing = true;
  let done = 0;
  let failed: string | null = null;
  try {
    for (;;) {
      const q = readQueue(storeId);
      if (!q.length) break;
      try {
        await saveBills(storeId, q[0].bills, q[0].orderIds);
        done += q[0].bills.length;
        writeQueue(storeId, readQueue(storeId).slice(1));
      } catch (e) {
        if (!isNetworkError(e)) failed = e instanceof Error ? e.message : String(e);
        break;
      }
    }
  } finally {
    syncing = false;
  }
  return { done, failed };
}

/** Save bills now, or keep them on this device when offline. */
export async function saveBillsOrQueue(storeId: string, bills: BillDraft[], orderIds: string[] = []): Promise<{ invoices: Invoice[]; offline: boolean }> {
  if (!IS_DEMO && typeof navigator !== "undefined" && !navigator.onLine) return { invoices: queueBills(storeId, bills, orderIds), offline: true };
  const withIds = bills.map((b) => ({ ...b, local_id: b.local_id ?? `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }));
  try {
    return { invoices: await saveBills(storeId, withIds, orderIds), offline: false };
  } catch (e) {
    if (!IS_DEMO && isNetworkError(e)) return { invoices: queueBills(storeId, withIds, orderIds), offline: true };
    throw e;
  }
}

/** Online status + bills waiting to upload; uploads them when the connection is back. */
export function useOfflineSync(storeId: string, onSynced?: (n: number) => void) {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const refresh = () => {
      setOnline(navigator.onLine);
      setPending(pendingCount(storeId));
    };
    const trySync = async () => {
      refresh();
      if (!navigator.onLine || !pendingCount(storeId)) return;
      const r = await syncPending(storeId);
      refresh();
      if (r.done) onSynced?.(r.done);
    };
    trySync();
    const t = setInterval(trySync, 30_000);
    window.addEventListener("online", trySync);
    window.addEventListener("offline", refresh);
    window.addEventListener(EVENT, refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", trySync);
      window.removeEventListener("offline", refresh);
      window.removeEventListener(EVENT, refresh);
    };
    // onSynced is a callback from the page; re-running on every render isn't wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);
  return { online, pending };
}
