"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { subscribe } from "./api";

/** Runs an async loader, re-runs it when `deps` change, and exposes reload(). */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);

  useEffect(() => {
    loaderRef.current = loader;
  });

  const reload = useCallback(async () => {
    try {
      const out = await loaderRef.current();
      setData(out);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loaderRef.current = loader;
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload, setData };
}

/** Re-runs `cb` whenever this store's data changes (realtime in live mode). */
export function useLive(storeId: string | undefined, cb: () => void) {
  const cbRef = useRef(cb);
  useEffect(() => {
    cbRef.current = cb;
  });
  useEffect(() => {
    if (!storeId) return;
    return subscribe(storeId, () => cbRef.current());
  }, [storeId]);
}
