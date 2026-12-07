"use client";
/**
 * Bluetooth receipt printer, straight from the browser (Web Bluetooth).
 * Works in Chrome / Edge on Android, Windows, Mac and ChromeOS, including the
 * installed ZappShop app, with printers that have Bluetooth Low Energy (most
 * cheap 58 mm / 80 mm printers do). The first time, the owner picks the printer
 * once; after that we reconnect by ourselves and print in a second.
 * iPhone / iPad browsers don't allow Bluetooth, so they use the normal print page.
 */
import { create } from "zustand";
import type { PaperWidth } from "./escpos";

/* Minimal Web Bluetooth types (not in TypeScript's DOM library). */
type Char = {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse?: (v: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
  writeValue: (v: BufferSource) => Promise<void>;
};
type Service = { uuid: string; getCharacteristics: () => Promise<Char[]> };
type Gatt = { connected: boolean; connect: () => Promise<Gatt>; disconnect: () => void; getPrimaryServices: () => Promise<Service[]> };
type Device = EventTarget & { id: string; name?: string; gatt?: Gatt; watchAdvertisements?: (o?: { signal?: AbortSignal }) => Promise<void> };
type BT = {
  requestDevice: (o: unknown) => Promise<Device>;
  getDevices?: () => Promise<Device[]>;
  getAvailability?: () => Promise<boolean>;
};

/** Services used by common receipt printers (Goojprt, Xprinter, MTP, PT-210, "pocketPOS", cat printers…). */
const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000ae00-0000-1000-8000-00805f9b34fb",
  "0000af30-0000-1000-8000-00805f9b34fb",
  "0000ff80-0000-1000-8000-00805f9b34fb",
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "0000ffb0-0000-1000-8000-00805f9b34fb",
  "0000ffc0-0000-1000-8000-00805f9b34fb",
  "0000ffd0-0000-1000-8000-00805f9b34fb",
  "0000180a-0000-1000-8000-00805f9b34fb",
  "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
  "00001101-0000-1000-8000-00805f9b34fb",
];
/** Preferred characteristics to write to, when a printer has several. */
const PREFERRED = ["00002af1", "bef8d6c9", "49535343-8841", "0000ff02", "0000ffe1", "0000ae01", "0000fff2", "6e400002"];

const SAVED = "zappshop-printer";
type Saved = { id?: string; name?: string; width: PaperWidth };

function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) || "{}");
    return { id: s.id, name: s.name, width: s.width === 80 ? 80 : 58 };
  } catch {
    return { width: 58 };
  }
}
function writeSaved(s: Saved) {
  try { localStorage.setItem(SAVED, JSON.stringify(s)); } catch { /* private mode */ }
}

const bt = (): BT | null => (typeof navigator !== "undefined" && (navigator as unknown as { bluetooth?: BT }).bluetooth) || null;

/** Can this browser talk to a Bluetooth printer at all? */
export function bluetoothSupported() {
  return !!bt() && typeof window !== "undefined" && window.isSecureContext;
}

type State = {
  status: "idle" | "connecting" | "connected" | "printing";
  name: string;
  width: PaperWidth;
  /** A printer was picked before (on this device). */
  remembered: boolean;
};

export const usePrinter = create<State>(() => ({ status: "idle", name: "", width: 58, remembered: false }));

let device: Device | null = null;
let char: Char | null = null;
let loaded = false;

/** Load the remembered printer (call once on the client). */
export function loadPrinter() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  const s = readSaved();
  usePrinter.setState({ width: s.width, name: s.name ?? "", remembered: !!s.id });
}

export function setPaperWidth(width: PaperWidth) {
  writeSaved({ ...readSaved(), width });
  usePrinter.setState({ width });
}

function onDisconnect() {
  char = null;
  if (usePrinter.getState().status !== "connecting") usePrinter.setState({ status: "idle" });
}

async function findWritable(gatt: Gatt): Promise<Char> {
  const services = await gatt.getPrimaryServices();
  const found: Char[] = [];
  for (const s of services) {
    try {
      for (const c of await s.getCharacteristics()) if (c.properties.write || c.properties.writeWithoutResponse) found.push(c);
    } catch { /* some services refuse; skip */ }
  }
  if (!found.length) throw new Error("This printer didn't accept print data over Bluetooth. Use 'Other ways to print'.");
  return found.find((c) => PREFERRED.some((p) => c.uuid.startsWith(p))) ?? found[0];
}

async function attach(d: Device) {
  if (!d.gatt) throw new Error("This device isn't a Bluetooth printer.");
  if (device !== d) {
    device?.removeEventListener("gattserverdisconnected", onDisconnect);
    d.addEventListener("gattserverdisconnected", onDisconnect);
    device = d;
  }
  const gatt = await withTimeout(d.gatt.connect(), 12000, "Printer not found. Is it switched on and near this phone?");
  char = await findWritable(gatt);
  const name = d.name || "Bluetooth printer";
  writeSaved({ ...readSaved(), id: d.id, name });
  usePrinter.setState({ status: "connected", name, remembered: true });
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string) {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(msg)), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}

/** Try the printer picked before, without asking (Chrome keeps the permission). */
async function reconnectRemembered(): Promise<boolean> {
  if (device?.gatt) {
    try { await attach(device); return true; } catch { /* fall through */ }
  }
  const b = bt();
  const id = readSaved().id;
  if (!b?.getDevices || !id) return false;
  try {
    const list = await b.getDevices();
    const d = list.find((x) => x.id === id);
    if (!d) return false;
    await attach(d);
    return true;
  } catch {
    return false;
  }
}

/**
 * Make sure a printer is connected. Must be called from a tap (the browser
 * only shows its printer list after a tap). `pick` = always show the list.
 */
export async function connectPrinter(pick = false): Promise<boolean> {
  const b = bt();
  if (!b || !bluetoothSupported()) throw new Error("This browser can't use Bluetooth. Use Chrome on Android or a computer.");
  if (!pick && char && device?.gatt?.connected) return true;
  usePrinter.setState({ status: "connecting" });
  try {
    if (!pick) {
      // Ask for the list first if nothing is remembered, so the tap isn't used up waiting.
      if (readSaved().id && (await reconnectRemembered())) return true;
    }
    let d: Device;
    try {
      d = await b.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    } catch (e) {
      const n = (e as Error).name;
      if (n === "NotFoundError") { usePrinter.setState({ status: "idle" }); return false; } // closed the list
      if (n === "SecurityError") throw new Error("Tap the button again to choose your printer.");
      if (n === "NotAllowedError") throw new Error("Bluetooth is blocked for this site. Allow it in the browser settings.");
      throw e;
    }
    await attach(d);
    return true;
  } catch (e) {
    usePrinter.setState({ status: "idle" });
    const m = (e as Error).message || "";
    if (/bluetooth adapter not available|Bluetooth is not available|adapter/i.test(m)) throw new Error("Turn on Bluetooth on this phone, then try again.");
    throw e;
  }
}

export function forgetPrinter() {
  try { device?.gatt?.disconnect(); } catch { /* ignore */ }
  device = null;
  char = null;
  writeSaved({ width: readSaved().width });
  usePrinter.setState({ status: "idle", name: "", remembered: false });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Send bytes to the connected printer, in small pieces it can keep up with. */
async function send(data: Uint8Array) {
  if (!char) throw new Error("Printer not connected.");
  const c = char;
  const withResp = c.properties.write && c.writeValueWithResponse;
  const size = withResp ? 180 : 100;
  for (let i = 0; i < data.length; i += size) {
    const piece = data.slice(i, i + size);
    if (withResp) await c.writeValueWithResponse!(piece);
    else if (c.writeValueWithoutResponse) { await c.writeValueWithoutResponse(piece); await sleep(18); }
    else await c.writeValue(piece);
  }
}

/** Connect if needed (from a tap) and print. Returns false if the owner closed the printer list. */
export async function printBytes(make: (width: PaperWidth) => Uint8Array): Promise<boolean> {
  loadPrinter();
  if (!(await connectPrinter())) return false;
  usePrinter.setState({ status: "printing" });
  try {
    try {
      await send(make(usePrinter.getState().width));
    } catch {
      // Dropped in the middle (printer slept)? Reconnect once and try again.
      if (!(await reconnectRemembered())) throw new Error("Lost the printer. Check it's on, then tap Print again.");
      await send(make(usePrinter.getState().width));
    }
    return true;
  } finally {
    usePrinter.setState({ status: char ? "connected" : "idle" });
  }
}
