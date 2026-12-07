/**
 * The ZappShop Android app (android-app/ in this repo) opens the website and
 * adds `window.ZappShopNative`: a direct line to Bluetooth printers paired in
 * the phone's settings (classic Bluetooth, like Zomato / Swiggy apps).
 * Results of slow calls come back through window.__zsNativeDone(id, ok, msg).
 */
type Native = {
  version(): string;
  state(): string;
  requestBluetooth(id: string): void;
  paired(): string;
  openBluetoothSettings(): void;
  enableBluetooth(): void;
  print(id: string, address: string, base64: string): void;
  disconnect(): void;
};

export type PairedDevice = { name: string; address: string; printer: boolean };

/** Where the Android app can be downloaded. */
export const APK_URL = "/download/zappshop.apk";

export function native(): Native | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { ZappShopNative?: Native }).ZappShopNative ?? null;
}

/** Running inside the ZappShop Android app? */
export const isNativeApp = () => !!native();

const pending = new Map<string, { res: () => void; rej: (e: Error) => void }>();
let seq = 0;

/** Call a slow native function and wait for its answer. */
export function nativeCall(fn: (id: string) => void): Promise<void> {
  const w = window as unknown as { __zsNativeDone?: (id: string, ok: boolean, msg: string) => void };
  w.__zsNativeDone ??= (id, ok, msg) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (ok) p.res();
    else p.rej(new Error(msg || "Something went wrong"));
  };
  const id = `n${++seq}`;
  return new Promise<void>((res, rej) => {
    pending.set(id, { res, rej });
    try {
      fn(id);
    } catch (e) {
      pending.delete(id);
      rej(e as Error);
    }
  });
}

export function pairedDevices(): PairedDevice[] {
  try {
    return JSON.parse(native()?.paired() ?? "[]") as PairedDevice[];
  } catch {
    return [];
  }
}

export function toBase64(u8: Uint8Array) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
